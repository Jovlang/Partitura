import {Take, chronological, slotAt, type TurnHost, type Turn} from "./audio-turns";
import {bindMenuButton, showButtonMenu} from "./menu-button";
import {PracticeClock, encodePracticeTrack} from "./audio-pitch";
import {App, FuzzySuggestModal, Menu, Modal, Setting, TFile, setIcon} from "obsidian";
import {AudioLoopSession, minAudioLoopSeconds} from "./audio-loop";
import type {AudioLoopState} from "./audio-loop";
import {AudioLoopPlayback} from "./audio-loop-playback";
import {projectLoopTimeline} from "./audio-loop-timeline";
import {maxMp3ArtworkFileBytes, readMp3Artwork} from "./mp3-artwork";
import {
  audioSidecarSuffix, isAudioPath, maxAudioSidecarBytes, parseScoreAudio,
  relativeAudioPath, resolveAudioPath, serializeScoreAudio,
} from "./score-audio-model";
import type {AudioMarker, ScoreAudioDocument, ScoreTrack} from "./score-audio-model";

class TrackPicker extends FuzzySuggestModal<TFile> {
  constructor(private readonly host: App, private readonly choose: (file: TFile) => void) {
    super(host);
    this.setPlaceholder("Choose an audio file in this vault");
  }
  getItems(): TFile[] { return this.host.vault.getFiles().filter(file => isAudioPath(file.path)); }
  getItemText(file: TFile): string { return file.path; }
  onChooseItem(file: TFile): void { this.choose(file); }
}

class TrackNameModal extends Modal {
  constructor(app: App, private readonly initial: string, private readonly submit: (label: string) => void, private readonly heading = "Name audio track") {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(this.heading);
    const form = this.contentEl.createEl("form");
    const name = form.createEl("input", {type: "text", attr: {"aria-label": this.heading, maxlength: "120", required: ""}});
    name.value = this.initial;
    form.createEl("button", {text: "Save name", attr: {type: "submit"}});
    form.onsubmit = event => {
      event.preventDefault();
      const label = name.value.trim();
      if (!label) return;
      this.close();
      this.submit(label);
    };
    name.focus();
    name.select();
  }
}

class MarkerManager extends Modal {
  constructor(app: App, private readonly markers: AudioMarker[], private readonly remove: (marker: AudioMarker) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("Manage audio markers");
    for (const marker of this.markers) {
      new Setting(this.contentEl).setName(marker.label).setDesc(formatTime(marker.seconds))
        .addButton(button => button.setButtonText("Remove").onClick(() => {
          this.close();
          this.remove(marker);
        }));
    }
  }
}

const rates = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

// Whole-file artwork reads must not pile up while switching tracks or scores.
let artworkReadQueue = Promise.resolve();

export interface MarkerPlaybackPreference {
  get(): boolean;
  set(enabled: boolean): void;
}

export class ScoreAudioPanel {
  private readonly panel: HTMLElement;
  private readonly trackTitle: HTMLButtonElement;
  private readonly titleText: HTMLElement;
  private readonly artwork: HTMLElement;
  private readonly artworkFallback: HTMLElement;
  private artworkRequest = 0;
  private artworkUrl: string | null = null;
  private artworkImage: HTMLImageElement | null = null;
  private readonly play: HTMLButtonElement;
  private readonly seek: HTMLInputElement;
  private readonly time: HTMLElement;
  private readonly player: HTMLAudioElement;
  private readonly loop = new AudioLoopSession();
  private readonly playback: AudioLoopPlayback;
  private readonly audioDocument: Document;
  private readonly onVisibilityChange = () => this.playback.refreshFrame();
  private readonly loopButton: HTMLButtonElement;
  private readonly seekRail: HTMLElement;
  private readonly loopBand: HTMLElement;
  private readonly loopA: HTMLElement;
  private readonly loopB: HTMLElement;
  private drawnLoop: AudioLoopState | null = null;
  private drawnDuration = 0;
  private readonly loopNotice: HTMLElement;
  private loopMenu: Menu | null = null;
  private readonly bookmarks: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private rate = 1;
  private readonly clock: PracticeClock;
  private readonly pitch: HTMLButtonElement;
  private readonly pitchSupported: boolean;
  private trackFile: TFile | null = null;
  private pcm: ReturnType<typeof encodePracticeTrack> | null = null;
  private pitchUrl: string | null = null;
  private preparing = false;
  private steps = 0;
  private pendingPitch: number | null = null;
  private readonly pitchPicker: HTMLDialogElement;
  private renderPitch: (value: number) => void = () => {};
  private readonly status: HTMLElement;
  private readonly scorePath: string;
  private data: ScoreAudioDocument;
  private selected = -1;
  private disposed = false;
  private busy = false;
  private editable = false;
  private modal: Modal | null = null;

  constructor(parent: HTMLElement, private readonly app: App, private readonly score: TFile, private readonly fingerprint: string,
    private readonly markerPlayback: MarkerPlaybackPreference,
    private readonly pages: TurnHost,
  ) {
    this.scorePath = score.path;
    this.data = this.emptyDocument();
    this.panel = parent;
    this.panel.hidden = true;
    const controls = this.panel.createDiv({cls: "partitura-audio-controls"});
    this.trackTitle = controls.createEl("button", {
      cls: "partitura-audio-title", attr: {type: "button", "aria-haspopup": "menu"},
    });
    this.artwork = this.trackTitle.createSpan({cls: "partitura-audio-artwork", attr: {"aria-hidden": "true"}});
    this.artworkFallback = this.artwork.createSpan();
    setIcon(this.artworkFallback, "music");
    this.titleText = this.trackTitle.createSpan({cls: "partitura-audio-title-label"});
    setIcon(this.trackTitle.createSpan({cls: "partitura-audio-chevron"}), "chevron-down");
    bindMenuButton(this.trackTitle, () => {
      if (this.data.tracks.length) this.showActions();
      else this.pick();
    });
    controls.createDiv({cls: "partitura-toolbar-divider", attr: {"aria-hidden": "true"}});
    this.play = controls.createEl("button", {cls: "clickable-icon partitura-audio-play", attr: {type: "button"}});
    this.speed = controls.createEl("button", {
      cls: "partitura-audio-speed", text: "1×",
      attr: {type: "button", "aria-label": "Playback speed: 1×", "aria-haspopup": "menu"},
    });
    bindMenuButton(this.speed, () => this.showSpeeds());
    this.pitch = controls.createEl("button", {
      cls: "partitura-audio-speed", attr: {type: "button", "aria-haspopup": "menu"},
    });
    this.pitch.setAttribute("aria-haspopup", "dialog");
    this.pitchPicker = this.createPitchPicker();
    this.setPitchLabel(0);
    this.bookmarks = controls.createEl("button", {
      cls: "clickable-icon", attr: {type: "button", "aria-label": "Audio markers", "aria-haspopup": "menu"},
    });
    setIcon(this.bookmarks, "map-pin");
    bindMenuButton(this.bookmarks, () => this.showMarkers());
    this.loopButton = controls.createEl("button", {
      cls: "partitura-audio-loop-button", attr: {type: "button", "aria-label": "A/B loop", "aria-haspopup": "menu"},
    });
    this.loopButton.createSpan({text: "A/B"});
    bindMenuButton(this.loopButton, () => this.showLoopMenu());
    const timeline = controls.createDiv({cls: "partitura-audio-timeline"});
    this.seekRail = timeline.createDiv({cls: "partitura-audio-rail", attr: {"aria-hidden": "true"}});
    this.loopBand = this.seekRail.createDiv({cls: "partitura-audio-loop-band"});
    this.loopA = this.seekRail.createSpan({cls: "partitura-audio-loop-mark is-a", text: "A"});
    this.loopB = this.seekRail.createSpan({cls: "partitura-audio-loop-mark is-b", text: "B"});
    this.seek = timeline.createEl("input", {
      cls: "partitura-audio-seek", type: "range", attr: {min: "0", max: "0", step: "0.1", "aria-label": "Playback position"},
    });
    this.time = controls.createSpan({cls: "partitura-audio-time"});
    this.loopNotice = this.panel.createDiv({cls: "partitura-audio-status", attr: {role: "status"}});
    this.player = this.panel.createEl("audio", {attr: {preload: "metadata", hidden: ""}});
    this.clock = new PracticeClock(this.player);
    this.pitchSupported = "preservesPitch" in this.player || "webkitPreservesPitch" in this.player;
    this.player.preservesPitch = true;
    // Older WebKit versions expose the prefixed pitch control.
    const webkit = this.player as HTMLAudioElement & {webkitPreservesPitch?: boolean};
    if ("webkitPreservesPitch" in webkit) webkit.webkitPreservesPitch = true;
    this.status = this.panel.createDiv({cls: "partitura-audio-status", attr: {role: "status"}});
    this.stopTake = this.panel.createEl("button", {text: "● Recording page turns · Stop & save", cls: "mod-warning"});
    this.stopTake.hidden = true;
    this.stopTake.onclick = () => this.finishTake();
    this.audioDocument = this.panel.ownerDocument;
    const frameWindow = this.audioDocument.defaultView ?? window;
    this.playback = new AudioLoopPlayback(this.clock, this.loop, {
      available: () => this.audioAvailable(),
      visible: () => this.audioDocument.visibilityState === "visible",
      requestFrame: callback => frameWindow.requestAnimationFrame(callback),
      cancelFrame: id => frameWindow.cancelAnimationFrame(id),
      playFailed: () => {
        this.status.setText("Could not start playback. Check the audio file and try again.");
        this.updateTransport();
      },
    });
    this.audioDocument.addEventListener("visibilitychange", this.onVisibilityChange);
    this.player.onerror = () => {
      if (this.disposed || !this.player.hasAttribute("src") || !this.player.error) return;
      this.pendingPitch = null;
      if (this.steps) {
        void this.transpose(0);
        this.status.setText("Transposed playback failed. Restored the original key.");
        return;
      }
      this.playback.failSource();
      this.status.setText("Could not play this file. Check that it has synced and that this device supports its format.");
      this.updateTransport();
    };
    this.play.onclick = () => {
      if (this.playback.playing) this.playback.pause();
      else this.playback.start();
      this.updateTransport();
    };
    this.seek.oninput = () => {
      if (!this.seek.disabled) this.playback.manualSeek(Number(this.seek.value));
      this.updateTransport();
    };
    this.player.onloadedmetadata = () => {
      this.revalidateLoop();
      this.applyRate();
      this.updateTransport();
      this.applyPendingPitch();
    };
    this.player.addEventListener("durationchange", () => this.revalidateLoop());
    this.player.addEventListener("timeupdate", () => this.playback.checkBoundary());
    for (const event of ["timeupdate", "playing", "seeked"]) {
      this.player.addEventListener(event, () => {
        if (event !== "timeupdate" || !this.player.paused) this.followTime();
      });
    }
    this.player.addEventListener("ended", () => this.playback.ended());
    this.player.addEventListener("seeked", () => this.playback.seeked());
    for (const event of ["playing", "pause", "emptied"]) {
      this.player.addEventListener(event, () => this.playback.refreshFrame());
    }
    for (const event of ["timeupdate", "durationchange", "play", "playing", "pause", "ended", "seeked", "emptied"]) {
      this.player.addEventListener(event, () => { if (!this.disposed) this.updateTransport(); });
    }
    this.render();
    void this.load();
  }

  toggle(): boolean {
    if (this.disposed) return false;
    if (this.take) return true;
    this.panel.hidden = !this.panel.hidden;
    if (this.panel.hidden) {
      this.loopMenu?.hide();
      this.closePitchPicker();
    }
    if (!this.panel.hidden && !this.player.hasAttribute("src")) this.select(this.selected);
    return !this.panel.hidden;
  }

  private showActions(): void {
    const track = this.data.tracks[this.selected];
    const menu = new Menu();
    this.data.tracks.forEach((entry, index) => {
      menu.addItem(item => item.setTitle(entry.label).setChecked(index === this.selected).onClick(() => {
        if (this.selected !== index) this.select(index);
      }));
    });
    if (this.data.tracks.length) menu.addSeparator();
    menu.addItem(item => item.setTitle("Add track").setIcon("plus").onClick(() => this.pick()));
    if (track) {
      menu.addItem(item => item.setTitle("Rename track").setIcon("pencil").onClick(() => this.renameTrack()));
      menu.addItem(item => item.setTitle("Unlink track (keep audio file)").setIcon("unlink").onClick(() => {
        void this.edit(tracks => {
          tracks.splice(this.findTrack(tracks, track), 1);
          return -1;
        });
      }));
    }
    showButtonMenu(this.trackTitle, menu);
  }

  private audioAvailable(): boolean {
    return !this.disposed && this.player.hasAttribute("src") && !this.player.error;
  }

  private revalidateLoop(): void {
    if (!this.audioAvailable() || this.player.readyState < this.player.HAVE_METADATA) return;
    this.loop.revalidate(this.clock.duration);
    this.playback.loopChanged();
  }

  private readonly stopTake: HTMLButtonElement;
  private take: Take | null = null;
  private following = false;

  pageChanged(page: number): void {
    this.take?.record(this.clock.currentTime, page);
  }

  private followTime(): void {
    const track = this.data.tracks[this.selected];
    if (!track || !this.following || this.take || !this.audioAvailable() || this.seek.disabled) return;
    const slot = slotAt(this.pages.read(track.path), this.clock.currentTime, this.pages.order());
    if (slot !== undefined && this.pages.order()[slot - 1] !== this.pages.current()) this.pages.jump(slot);
  }

  private finishTake(): void {
    const track = this.data.tracks[this.selected];
    if (!track || !this.take || this.disposed || !this.pages.writable()) return;
    this.pages.save(track.path, this.take.finish());
    this.take = null;
    this.stopTake.hidden = true;
    this.following = true;
    this.render();
  }

  private turnMenu(menu: Menu, track: ScoreTrack): void {
    const turns = this.pages.read(track.path);
    const current = () => !this.disposed && this.data.tracks[this.selected] === track && !this.take;
    const record = () => {
      if (!current() || !this.pages.writable() || this.seek.disabled) return;
      this.take = new Take();
      this.pageChanged(this.pages.current());
      this.stopTake.hidden = false;
      this.render();
      if (!this.playback.playing) this.playback.start();
    };
    menu.addItem(item => item.setTitle(turns.length ? "Replace page-turn recording…" : "Record page turns")
      .setIcon("circle").setDisabled(this.seek.disabled || !this.pages.writable()).onClick(() => {
        if (!turns.length) return record();
        const modal = new Modal(this.app);
        modal.setTitle("Replace page turns for " + track.label + "?");
        modal.contentEl.createEl("p", {text: "The existing turns will be replaced when you stop and save."});
        new Setting(modal.contentEl).addButton(b => {
          // setDestructive was added in Obsidian 1.13.
          if (typeof b.setDestructive === "function") b.setDestructive();
          else b.buttonEl.addClass("mod-warning");
          b.setButtonText("Record replacement").onClick(() => { modal.close(); record(); });
        });
        this.modal = modal;
        modal.open();
      }));
    if (turns.length) {
      menu.addItem(item => item.setTitle("Automatic page turns").setChecked(this.following).onClick(() => {
        if (!current()) return;
        this.following = !this.following;
        this.followTime();
      }));
      menu.addItem(item => item.setTitle("Edit page turns…").setDisabled(!this.pages.writable()).onClick(() => {
        if (!current()) return;
        this.editTurns(turns, updated => {
          if (!current() || !this.pages.writable()) return;
          this.pages.save(track.path, updated);
          this.followTime();
        });
      }));
    }
    menu.addSeparator();
  }

  private editTurns(turns: Turn[], save: (updated: Turn[]) => void): void {
    const modal = new Modal(this.app);
    modal.setTitle("Page turns · seconds and original PDF page");
    const rows = modal.contentEl.createDiv();
    const draft = turns.map(turn => ({...turn}));
    for (const turn of draft) {
      const row = new Setting(rows).setName(formatTime(turn.seconds));
      row.addText(field => {
        const input = field.inputEl;
        input.type = "number";
        input.min = "0";
        input.step = "any";
        input.required = true;
        input.setAttribute("aria-label", "Audio seconds");
        field.setValue(String(turn.seconds)).onChange(() => { turn.seconds = input.valueAsNumber; });
      }).addDropdown(field => {
        field.selectEl.setAttribute("aria-label", "PDF page");
        const order = this.pages.order();
        if (!order.includes(turn.page)) field.addOption(String(turn.page), "Removed · " + turn.page);
        for (const page of order) field.addOption(String(page), "Page " + page);
        field.setValue(String(turn.page)).onChange(value => { turn.page = Number(value); });
      }).addExtraButton(b => b.setIcon("trash-2").setTooltip("Remove turn").onClick(() => {
        draft.splice(draft.indexOf(turn), 1);
        row.settingEl.remove();
      }));
    }
    new Setting(modal.contentEl).addButton(b => b.setButtonText("Save").setCta().onClick(() => {
      for (const input of Array.from(rows.querySelectorAll("input"))) if (!input.reportValidity()) return;
      save(chronological(draft));
      modal.close();
    }));
    this.modal = modal;
    modal.open();
  }

  private showMarkers(): void {
    const track = this.data.tracks[this.selected];
    if (!track) return;
    const menu = new Menu();
    const generation = this.playback.sourceGeneration;
    this.turnMenu(menu, track);
    const markers = [...(track.markers ?? [])].sort((a, b) => a.seconds - b.seconds);
    for (const marker of markers) {
      menu.addItem(item => item.setTitle(formatTime(marker.seconds) + " · " + marker.label)
        .setDisabled(this.seek.disabled || marker.seconds > this.clock.duration).onClick(() => {
          if (generation !== this.playback.sourceGeneration || this.seek.disabled) return;
          this.playback.manualSeek(Math.min(marker.seconds, this.clock.duration));
          if (this.markerPlayback.get() && this.player.paused) this.playback.start();
          this.updateTransport();
        }));
    }
    if (markers.length) menu.addSeparator();
    const markTime = this.clock.currentTime;
    menu.addItem(item => item.setTitle("Mark " + formatTime(markTime)).setIcon("bookmark-plus")
      .setDisabled(!this.editable || this.busy || this.seek.disabled || markers.length >= 100).onClick(() => {
        const modal = new TrackNameModal(this.app, "", label => {
          this.changeMarkers(track, current => [...current, {id: crypto.randomUUID(), label, seconds: markTime}]);
        }, "Name audio marker");
        this.modal = modal;
        modal.open();
      }));
    if (markers.length) {
      menu.addItem(item => item.setTitle("Manage markers…").setIcon("list")
        .setDisabled(!this.editable || this.busy).onClick(() => {
          const modal = new MarkerManager(this.app, markers, marker => {
            this.changeMarkers(track, current => current.filter(candidate => candidate.id !== marker.id));
          });
          this.modal = modal;
          modal.open();
        }));
    }
    menu.addSeparator();
    menu.addItem(item => item.setTitle("Play when selecting a marker").setChecked(this.markerPlayback.get())
      .onClick(() => this.markerPlayback.set(!this.markerPlayback.get())));
    showButtonMenu(this.bookmarks, menu);
  }

  private changeMarkers(track: ScoreTrack, update: (markers: AudioMarker[]) => AudioMarker[]): void {
    void this.edit(tracks => {
      const index = this.findTrack(tracks, track);
      const current = tracks[index]!;
      tracks[index] = {...current, markers: update(current.markers ?? [])};
      return index;
    }, true);
  }

  private canEditLoop(): boolean {
    return !this.busy && this.audioAvailable() && this.player.readyState >= this.player.HAVE_METADATA &&
      Number.isFinite(this.clock.duration) && this.clock.duration > 0;
  }

  private showLoopMenu(): void {
    if (!this.canEditLoop()) return;
    this.loopMenu?.hide();
    const menu = new Menu();
    this.loopMenu = menu;
    const generation = this.playback.sourceGeneration;
    const state = this.loop.state;
    const enabled = state.kind === "range" && state.enabled;
    if (state.kind !== "empty") {
      menu.addItem(item => item.setTitle(loopPointSummary(state)).setIsLabel(true));
    }
    const run = (action: () => string | null, mayActivate = false) => () => {
      if (generation !== this.playback.sourceGeneration || !this.canEditLoop() || this.panel.hidden) return;
      const error = action();
      this.loopNotice.setText(error ?? "");
      if (!error) this.playback.loopChanged(mayActivate);
      this.updateTransport();
    };
    menu.addItem(item => item.setTitle("Set A at current position").onClick(run(() => {
      const error = this.loop.setA(this.clock.currentTime, this.clock.duration);
      return error ? audioLoopErrors[error] : null;
    }, true)));
    menu.addItem(item => item.setTitle("Set B at current position").onClick(run(() => {
      const error = this.loop.setB(this.clock.currentTime, this.clock.duration);
      return error ? audioLoopErrors[error] : null;
    }, true)));
    menu.addSeparator();
    menu.addItem(item => item.setTitle("Repeat A/B").setChecked(enabled).setDisabled(state.kind !== "range").onClick(run(() => {
      if (this.loop.state.kind === "range" && this.loop.state.enabled) this.loop.disable();
      else if (!this.loop.enable(this.clock.duration)) return "Set valid A and B points first.";
      return null;
    }, true)));
    menu.addItem(item => item.setTitle("Clear A/B").setDisabled(state.kind === "empty").onClick(run(() => {
      this.loop.clear();
      return null;
    })));
    showButtonMenu(this.loopButton, menu, () => { if (this.loopMenu === menu) this.loopMenu = null; });
  }

  private updateLoopControls(): void {
    this.loopButton.disabled = !this.canEditLoop();
    const state = this.loop.state;
    const duration = this.seek.disabled ? 0 : this.clock.duration;
    if (this.drawnLoop === state && this.drawnDuration === duration) return;
    this.drawnLoop = state;
    this.drawnDuration = duration;
    const {a, b, enabled} = projectLoopTimeline(state, duration);
    this.seekRail.toggleClass("is-active", enabled);
    this.loopButton.toggleClass("is-active", enabled);
    this.loopA.hidden = a === null;
    this.loopB.hidden = b === null;
    this.loopBand.hidden = a === null || b === null;
    this.seekRail.style.setProperty("--partitura-loop-a", `${a ?? 0}%`);
    this.seekRail.style.setProperty("--partitura-loop-b", `${b ?? 0}%`);
    const label = `A/B loop ${enabled ? "on" : "off"}${a === null ? "" : `: ${loopPointSummary(state)}`}`;
    this.loopButton.setAttribute("aria-label", label);
  }

  private createPitchPicker(): HTMLDialogElement {
    const picker = this.panel.createEl("dialog", {
      cls: "partitura-pitch-picker", attr: {"aria-label": "Transpose audio"}
    });
    picker.createDiv({text: "Transpose audio"});
    const row = picker.createDiv({cls: "partitura-pitch-stepper"});
    const down = row.createEl("button", {text: "−", attr: {type: "button", "aria-label": "Down one semitone"}});
    const center = row.createDiv();
    const value = center.createDiv({cls: "partitura-pitch-value"});
    const caption = center.createDiv();
    const up = row.createEl("button", {text: "+", attr: {type: "button", "aria-label": "Up one semitone"}});
    const slider = picker.createEl("input", {
      type: "range", attr: {min: "-12", max: "12", step: "1", "aria-label": "Transpose in semitones"}
    });
    const scale = picker.createDiv({cls: "partitura-pitch-scale", attr: {"aria-hidden": "true"}});
    for (const text of ["−12", "0", "+12"]) scale.createSpan({text});
    const shortcuts = picker.createDiv({cls: "partitura-pitch-shortcuts"});
    const commit = (n: number) => {
      this.pendingPitch = Math.max(-12, Math.min(12, n));
      this.renderPitch(this.pendingPitch);
      this.applyPendingPitch();
    };
    for (const [label, n] of [["− Octave", -12], ["Reset", 0], ["+ Octave", 12]] as const) {
      shortcuts.createEl("button", {text: label, attr: {type: "button"}}).onclick = () => commit(n);
    }
    this.renderPitch = n => {
      const number = n > 0 ? "+" + n : String(n).replace("-", "−");
      const unit = Math.abs(n) === 1 ? "semitone" : "semitones";
      value.setText(number);
      caption.setText(n ? unit : "Original key");
      slider.value = String(n);
      slider.setAttribute("aria-valuetext", n ? number + " " + unit : "Original key");
      down.disabled = n <= -12;
      up.disabled = n >= 12;
    };
    down.onclick = () => commit(slider.valueAsNumber - 1);
    up.onclick = () => commit(slider.valueAsNumber + 1);
    slider.oninput = () => this.renderPitch(slider.valueAsNumber);
    slider.onchange = () => commit(slider.valueAsNumber);
    picker.onkeydown = event => event.stopPropagation();
    const position = () => {
      this.renderPitch(this.pendingPitch ?? this.steps);
      const rect = this.pitch.getBoundingClientRect();
      const viewport = picker.ownerDocument.documentElement;
      const left = rect.left + (rect.width - picker.offsetWidth) / 2;
      picker.style.left = Math.max(8, Math.min(left, viewport.clientWidth - picker.offsetWidth - 8)) + "px";
      picker.style.top = Math.max(8, Math.min(rect.bottom + 6, viewport.clientHeight - picker.offsetHeight - 8)) + "px";
      slider.focus({preventScroll: true});
    };
    if (typeof picker.showPopover === "function") {
      picker.popover = "auto";
      this.pitch.popoverTargetElement = picker;
      picker.addEventListener("toggle", () => {
        if (picker.matches(":popover-open")) position();
      });
    } else {
      this.pitch.onclick = () => { picker.showModal(); position(); };

      picker.createEl("button", {text: "Done"}).onclick = () => picker.close();
    }
    return picker;
  }

  private closePitchPicker(): void {
    if (this.pitchPicker.open) this.pitchPicker.close();
    else if (this.pitchPicker.popover && this.pitchPicker.matches(":popover-open")) this.pitchPicker.hidePopover();
  }

  private applyPendingPitch(): void {
    if (this.pendingPitch === null || this.preparing || this.player.readyState < this.player.HAVE_METADATA) return;
    const target = this.pendingPitch;
    this.pendingPitch = null;
    void this.transpose(target).then(() => {
      if (!this.disposed && this.pendingPitch === null) this.renderPitch(this.steps);
    });
  }

  private async transpose(steps: number): Promise<void> {
    const file = this.trackFile;
    if (!file || this.preparing || this.steps === steps || this.disposed) return;
    const generation = this.playback.sourceGeneration;
    if (steps && !this.pcm) {
      if (file.stat.size > 32 * 1024 * 1024 || !(this.clock.duration <= 600) || !this.pitchSupported) {
        this.status.setText("Transpose requires pitch preservation and a track up to 10 minutes and 32 MiB.");
        return;
      }
      this.preparing = true;
      this.status.setText("Preparing audio for transposition…");
      this.updateTransport();
      try {
        const bytes = await this.app.vault.readBinary(file);
        if (generation !== this.playback.sourceGeneration) return;
        const audio = await new OfflineAudioContext(2, 1, 32000).decodeAudioData(bytes);
        if (generation !== this.playback.sourceGeneration) return;
        if (audio.duration > 600) throw new Error("Track too long");
        this.pcm = encodePracticeTrack(audio);
        // Keep the last choice made while the first decode was running.
        steps = this.pendingPitch ?? steps;
        this.pendingPitch = null;
        if (steps === this.steps) {
          this.status.setText("");
          return;
        }
      } catch {
        if (generation === this.playback.sourceGeneration) {
          this.pendingPitch = null;
          this.status.setText("Cannot transpose this track. Try a shorter mono or stereo recording.");
        }
        return;
      } finally {
        if (generation === this.playback.sourceGeneration) {
          this.preparing = false;
          this.updateTransport();
        }
      }
    }
    const shifted = steps ? this.pcm?.(steps) : null;
    const url = shifted ? URL.createObjectURL(shifted.blob) : null;
    const position = this.clock.currentTime;
    const playing = this.playback.playing;
    this.playback.resetSource();
    this.player.pause();
    this.clearPitchUrl();
    this.pitchUrl = url;
    this.clock.originalDuration = shifted ? this.clock.duration : null;
    this.clock.ratio = shifted?.ratio ?? 1;
    this.setPitchLabel(steps);
    this.status.setText("");
    this.player.src = url ?? this.app.vault.getResourcePath(file);
    if (!this.applyRate()) return;
    // Before metadata arrives, currentTime sets the default playback start.
    if (position > 0) this.clock.currentTime = position;
    if (playing) this.playback.start();
    this.updateTransport();
  }

  private setPitchLabel(steps: number): void {
    this.steps = steps;
    this.renderPitch(steps);
    const label = (steps > 0 ? "+" : "") + steps;
    this.pitch.toggleClass("is-active", steps !== 0);
    this.pitch.replaceChildren();
    setIcon(this.pitch, "music-2");
    if (steps) this.pitch.createSpan({text: label});
    const tooltip = steps ? "Transpose: " + label + " semitones" : "Transpose: original key";
    this.pitch.setAttribute("aria-label", tooltip);
  }

  private clearPitchUrl(): void {
    if (this.pitchUrl) URL.revokeObjectURL(this.pitchUrl);
    this.pitchUrl = null;
  }

  private showSpeeds(): void {
    const menu = new Menu();
    for (const rate of rates) {
      menu.addItem(item => item.setTitle(rate + "×").setChecked(rate === this.rate).onClick(() => {
        this.rate = rate;
        this.applyRate();
      }));
    }
    showButtonMenu(this.speed, menu);
  }

  dispose(): void {
    this.disposed = true;
    this.audioDocument.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.loop.dispose();
    this.modal?.close();
    this.modal = null;
    this.resetPlayer();
    this.panel.remove();
  }

  private emptyDocument(): ScoreAudioDocument {
    return {version: 1, fingerprint: this.fingerprint, tracks: []};
  }

  private get sidecarPath(): string { return this.scorePath + audioSidecarSuffix; }

  private async load(): Promise<void> {
    let error: unknown;
    try {
      const file = this.app.vault.getAbstractFileByPath(this.sidecarPath);
      if (file) {
        if (!(file instanceof TFile) || file.stat.size > maxAudioSidecarBytes) throw new Error("Cannot read this audio sidecar.");
        const data = parseScoreAudio(await this.app.vault.read(file), this.fingerprint, this.scorePath);
        if (this.disposed) return;
        this.data = data;
      }
      this.editable = true;
    } catch (cause) { error = cause; }
    if (this.disposed) return;
    this.render();
    this.select(this.data.tracks.length ? 0 : -1);
    if (error) this.status.setText(`Audio links were not changed: ${messageOf(error)}`);
  }

  private render(): void {
    const track = this.data.tracks[this.selected];
    this.artwork.hidden = !track;
    this.titleText.setText(track?.label ?? "Add track");
    this.trackTitle.setAttribute("aria-label", track?.label ?? "Add track");
    this.trackTitle.disabled = !this.editable || this.busy || !!this.take;
    if (track) this.trackTitle.setAttribute("aria-haspopup", "menu");
    else this.trackTitle.removeAttribute("aria-haspopup");
    this.updateTransport();
  }

  private updateTransport(): void {
    const available = this.audioAvailable();
    const playing = this.playback.playing;
    const duration = Number.isFinite(this.clock.duration) ? this.clock.duration : 0;
    const current = duration ? this.clock.currentTime : 0;
    const action = playing ? "Pause" : "Play";
    if (this.play.getAttribute("aria-label") !== action) setIcon(this.play, playing ? "pause" : "play");
    this.play.setAttribute("aria-label", action);
    this.play.disabled = !available;
    this.speed.disabled = !available;
    this.pitch.disabled = !available || this.preparing || this.player.readyState < this.player.HAVE_METADATA;
    this.seek.disabled = !available || this.player.readyState < this.player.HAVE_METADATA || duration <= 0;
    this.bookmarks.disabled = !!this.take || !this.data.tracks[this.selected] || this.busy;
    this.seek.max = String(duration);
    this.seek.value = String(current);
    this.seek.setAttribute("aria-valuetext", formatTime(current) + " / " + formatTime(duration));
    this.time.setText(formatTime(current) + " / " + formatTime(duration));
    this.updateLoopControls();
  }
  private clearTrackArtwork(): void {
    this.artworkRequest++;
    if (this.artworkImage) {
      this.artworkImage.onload = null;
      this.artworkImage.onerror = null;
      this.artworkImage.removeAttribute("src");
      this.artworkImage.remove();
      this.artworkImage = null;
    }
    if (this.artworkUrl) {
      URL.revokeObjectURL(this.artworkUrl);
      this.artworkUrl = null;
    }
    this.artworkFallback.hidden = false;
  }

  private queueTrackArtwork(file: TFile): void {
    if (file.extension.toLowerCase() !== "mp3" || file.stat.size > maxMp3ArtworkFileBytes) return;
    const request = this.artworkRequest;
    const isCurrent = () => !this.disposed && request === this.artworkRequest;
    artworkReadQueue = artworkReadQueue.then(async () => {
      if (!isCurrent() || file.stat.size > maxMp3ArtworkFileBytes) return;
      const buffer = await this.app.vault.readBinary(file);
      if (!isCurrent() || buffer.byteLength > maxMp3ArtworkFileBytes) return;
      const picture = readMp3Artwork(buffer);
      if (!picture) return;

      const image = this.artwork.createEl("img", {attr: {alt: "", decoding: "async", hidden: ""}});
      this.artworkImage = image;
      this.artworkUrl = URL.createObjectURL(new Blob([picture.bytes], {type: picture.mime}));
      image.onload = () => {
        if (!isCurrent()) return;
        this.artworkFallback.hidden = true;
        image.hidden = false;
      };
      image.onerror = () => {
        if (isCurrent()) this.clearTrackArtwork();
      };
      image.src = this.artworkUrl;
    }).catch(() => {
      if (isCurrent()) this.clearTrackArtwork();
    });
  }

  private resetPlayer(): void {
    this.pendingPitch = null;
    this.closePitchPicker();
    this.clearTrackArtwork();
    this.playback.resetSource();
    this.trackFile = null;
    this.pcm = null;
    this.preparing = false;
    this.clearPitchUrl();
    this.clock.originalDuration = null;
    this.clock.ratio = 1;
    this.setPitchLabel(0);
    this.loopMenu?.hide();
    this.loopNotice.empty();
    this.player.pause();
    if (this.player.hasAttribute("src")) {
      this.player.removeAttribute("src");
      this.player.load();
    }
  }

  private select(index: number): void {
    this.following = false;
    this.selected = index;
    this.resetPlayer();
    const track = this.data.tracks[index];
    const path = track ? resolveAudioPath(this.scorePath, track.path) : null;
    this.loop.select(path);
    this.render();
    if (!this.editable) return;
    this.status.setText("");
    if (!track || this.panel.hidden) return;
    const file = path && this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      this.status.setText("Audio file not found. Sync it, or add its new location and unlink this entry.");
      return;
    }
    this.trackFile = file;
    this.player.src = this.app.vault.getResourcePath(file);
    this.queueTrackArtwork(file);
    this.applyRate();
    this.updateTransport();
  }

  private applyRate(): boolean {
    try {
      this.player.defaultPlaybackRate = this.clock.rate(this.rate);
      this.player.playbackRate = this.clock.rate(this.rate);
    } catch {
      this.pendingPitch = null;
      if (this.steps) {
        void this.transpose(0);
        this.status.setText("This speed and pitch combination is not supported. Restored the original key.");
        return false;
      }
      this.rate = 1;
      this.player.defaultPlaybackRate = this.player.playbackRate = 1;
      this.status.setText("This playback speed is not supported on this device.");
    }
    const label = this.rate + "×";
    this.speed.setText(label);
    this.speed.setAttribute("aria-label", "Playback speed: " + label);
    return true;
  }

  private pick(): void {
    const modal = new TrackPicker(this.app, file => {
      const path = relativeAudioPath(this.scorePath, file.path);
      if (!path) {
        this.status.setText("Cannot link this audio path safely.");
        return;
      }
      void this.edit(tracks => {
        const existing = tracks.findIndex(track => resolveAudioPath(this.scorePath, track.path) === file.path);
        if (existing !== -1) return existing;
        return tracks.push({path, label: file.basename.slice(0, 120).trim() || "Audio track"}) - 1;
      });
    });
    this.modal = modal;
    modal.open();
  }

  private renameTrack(): void {
    const track = this.data.tracks[this.selected];
    if (!track) return;
    const modal = new TrackNameModal(this.app, track.label, label => {
      void this.edit(tracks => {
        const index = this.findTrack(tracks, track);
        tracks[index] = {...tracks[index]!, label};
        return index;
      });
    });
    this.modal = modal;
    modal.open();
  }

  private findTrack(tracks: ScoreTrack[], target: ScoreTrack): number {
    const index = tracks.findIndex(track => track.path === target.path && track.label === target.label);
    if (index < 0) throw new Error("This track changed elsewhere. Reopen the score and try again.");
    return index;
  }

  private async edit(update: (tracks: ScoreTrack[]) => number, keepPlayback = false): Promise<void> {
    if (this.disposed || this.busy || !this.editable) return;
    this.busy = true;
    this.render();
    let selected = this.selected;
    let error: unknown;
    try {
      if (this.score.path !== this.scorePath) throw new Error("The score moved. Reopen it before changing its audio links.");
      const vault = this.app.vault;
      const existing = vault.getAbstractFileByPath(this.sidecarPath);
      const change = (data: ScoreAudioDocument) => {
        this.data = data;
        selected = update(data.tracks);
        return serializeScoreAudio(data, this.scorePath);
      };
      const previous = this.data;
      try {
        if (existing instanceof TFile && existing.stat.size <= maxAudioSidecarBytes) {
          const raw = await vault.process(existing, current => {
            if (this.disposed || this.score.path !== this.scorePath || existing.path !== this.sidecarPath) {
              throw new Error("The score or its links changed location.");
            }
            return change(parseScoreAudio(current, this.fingerprint, this.scorePath));
          });
          this.data = parseScoreAudio(raw, this.fingerprint, this.scorePath);
        } else if (!existing && !previous.tracks.length) {
          await vault.create(this.sidecarPath, change(this.emptyDocument()));
        } else {
          throw new Error("Cannot safely edit this audio sidecar.");
        }
      } catch (cause) { this.data = previous; throw cause; }
    } catch (cause) { error = cause; }
    finally {
      this.busy = false;
      if (!this.disposed) {
        if (!error) {
          const linkedPaths = this.data.tracks.map(track => resolveAudioPath(this.scorePath, track.path));
          this.loop.forgetUnlinked(new Set(linkedPaths.filter(path => path !== null)));
        }
        const next = selected >= 0 && selected < this.data.tracks.length ? selected : (this.data.tracks.length ? 0 : -1);
        if (keepPlayback) {
          if (!error) this.selected = next;
          this.render();
        } else {
          this.select(next);
        }
        if (error) this.status.setText(`Could not save audio links: ${messageOf(error)}`);
      }
    }
  }
}

function formatTime(seconds: number): string {
  const n = Math.max(0, Math.floor(seconds));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

function formatLoopTime(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}

function loopPointSummary(state: AudioLoopState): string {
  const a = state.kind === "empty" ? "—" : formatLoopTime(state.a);
  const b = state.kind === "range" ? formatLoopTime(state.b) : "—";
  return `A ${a} · B ${b}`;
}

const audioLoopErrors = {
  "unavailable": "Wait for the audio to load.",
  "invalid-position": "Choose a position within the track.",
  "end-before-start": "B must be after A.",
  "too-short": `Leave at least ${minAudioLoopSeconds} seconds between A and B.`,
};

function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error); }

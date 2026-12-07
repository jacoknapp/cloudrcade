import { Emulator } from './index';
import { createWasmGameSave } from './wasm-game-save';

export class WasmPlayer extends Emulator {
  async loadEmscriptenModule() {
    // The embedded player constructs its own browser WASM instance.
  }

  async onStart(canvas) {
    try {
      await this.startWasmPlayer(canvas);
    } catch (error) {
      this.closeWasmPlayer();
      this.getApp().exit(error.message);
    }
  }

  async startWasmPlayer(canvas) {
    const app = this.getApp();
    const config = window.WrcadCloudConfig;
    const target = new URL(config.n3dsWasmUrl, window.location.origin);
    if (target.origin !== window.location.origin || !target.pathname.startsWith('/play/3dx/')) {
      throw new Error('The 3DS WASM player must use the configured CloudRcade origin.');
    }
    if (!this.uid) throw new Error('The game has no CloudRcade save identity.');
    this.saveStatePrefix = app.getStoragePath(`${this.uid}/`);
    this.saveStatePath = `${this.saveStatePrefix}${this.SAVE_NAME}`;
    this.gameSave = createWasmGameSave(this.getSaveManager(), this.saveStatePath,
      this.loadMessageCallback, this.saveMessageCallback);

    const frame = this.playerFrame = document.createElement('iframe');
    frame.title = 'Nintendo 3DS WASM player';
    frame.allow = 'autoplay; gamepad';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;background:black;';
    frame.src = target.href;
    canvas.style.display = 'none';
    canvas.after(frame);
    const deadline = Date.now() + 20000;
    while (!frame.contentWindow?.D3WShell?.emulator()) {
      if (this.playerFrame !== frame) return;
      if (Date.now() >= deadline) throw new Error('The 3DS WASM player did not start.');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const shell = this.wasmShell = frame.contentWindow.D3WShell;
    const showPause = () => { if (this.pause(true)) this.showPauseMenu(); };
    shell.setGameSaveHost({ ...this.gameSave, pause: showPause });
    if (config.n3dsKeysUrl) {
      const keyUrl = new URL(config.n3dsKeysUrl, window.location.origin);
      if (keyUrl.origin !== window.location.origin) throw new Error('Invalid 3DS keys endpoint.');
      const response = await fetch(keyUrl, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
      if (!response.ok) throw new Error('The configured 3DS keys are unavailable.');
      // Azahar's optional section headers are outside the WASM key grammar.
      const keys = (await response.text()).split(/\r?\n/).filter(line => !/^\s*:(?:AES|RSA|ECC)\s*$/.test(line));
      shell.setKeysText(keys.join('\n'));
    }
    if (this.playerFrame !== frame) return;
    if (this.lazyRom) await shell.loadRomUrl(this.lazyRom.url);
    else await shell.loadRom(new frame.contentWindow.Uint8Array(this.romBytes), this.filename || this.game);
    if (this.playerFrame !== frame) return;
    this.romBytes = null;
    const emulator = shell.emulator();
    if (emulator.state !== 'ready') throw new Error('The 3DS WASM player could not load the game.');
    app.setState({ loadingMessage: null, loadingPercent: null });
    frame.contentWindow.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.repeat) showPause();
    });
    frame.contentWindow.focus();
    await emulator.start();
  }

  async saveState() {
    await this.gameSave?.flush();
  }

  async onShowPauseMenu() {
    try {
      await this.saveState();
    } catch (error) {
      this.getSaveManager().errorCallback?.(error.message);
    }
  }

  onPause(paused) {
    const emulator = this.wasmShell?.emulator();
    if (paused) {
      emulator?.stop();
      if (this.playerFrame) this.playerFrame.style.display = 'none';
    } else {
      if (this.playerFrame) {
        this.playerFrame.style.display = 'block';
        this.playerFrame.contentWindow.focus();
      }
      emulator?.start().catch(error => this.getApp().exit(error.message));
    }
  }

  closeWasmPlayer() {
    this.wasmShell?.emulator()?.stop();
    this.playerFrame?.remove();
    this.playerFrame = null;
  }
}

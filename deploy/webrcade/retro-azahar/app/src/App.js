import React, { Fragment } from "react";

import {
  WebrcadeRetroApp
} from '@webrcade/app-common';

import { Emulator } from './emulator';
import { WasmPlayer } from './emulator/wasm-player';
import { EmulatorPauseScreen } from './pause';

import './App.scss';

const STREAMING_THRESHOLD = 512 * 1024 * 1024;

class App extends WebrcadeRetroApp {
  createEmulator(app, isDebug) {
    return window.WrcadCloudConfig?.n3dsWasmUrl ? new WasmPlayer(app, isDebug) : new Emulator(app, isDebug);
  }

  isRomProgressBased() {
    return true;
  }

  // Games are several hundred MB or more; keep them out of the WASM heap.
  isHeapAllocEnabled() {
    return false;
  }

  // Games above the streaming threshold are not downloaded: the emulator reads them on
  // demand, and only the start of the file is returned here (it also identifies the game).
  async fetchResponseBuffer(response, heapAllocCallback = null) {
    const length = parseInt(response.headers.get('Content-Length'));
    const ranges = (response.headers.get('Accept-Ranges') || '').toLowerCase();
    if (!(length > STREAMING_THRESHOLD) || ranges !== 'bytes' || !response.url) {
      return super.fetchResponseBuffer(response, heapAllocCallback);
    }

    const url = response.url;
    try { await response.body.cancel(); } catch (e) { /* already closed */ }
    return this.emulator.setLazyRom(url, length).readHeader();
  }

  async onPreExit() {
    try {
      // Persist saves before releasing the runtime and its workers.
      await super.onPreExit();
      if (this.emulator instanceof WasmPlayer && this.isExitFromPause()) await this.emulator.saveState();
      // Reports are already stored locally before their optional cloud upload.
      // Do not hold exit open indefinitely for a diagnostic upload.
      await Promise.race([
        this.emulator.shaderFailures.close().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 1000)),
      ]);
    } finally {
      this.emulator.closeWasmPlayer?.();
      const module = window.Module;
      if (module) {
        // A core that aborted while starting can throw here; the remaining
        // clean-up (ROM cache, listeners, audio) must still run.
        try {
          if (module._toggleMainLoop) module._toggleMainLoop(0);
          if (module.PThread) module.PThread.terminateAllThreads();
        } catch (e) { /* nothing left to stop */ }
      }
      if (this.emulator.lazyRom) this.emulator.lazyRom.close();
      if (this.emulator.resumeAudio) {
        for (const event of ['pointerdown', 'touchend', 'keydown']) {
          document.removeEventListener(event, this.emulator.resumeAudio, true);
        }
      }
      if (this.emulator.timingAudioContext) {
        this.emulator.timingAudioContext.removeEventListener(
          'statechange', this.emulator.updateFrameTiming,
        );
        this.emulator.timingAudioContext = null;
      }
      const context = module && module.RWA && module.RWA.context;
      if (context && context.state !== 'closed') await context.close().catch(() => {});
    }
  }

  isDiscBased() {
    return false;
  }

  getBiosMap() {
    return {};
  }

  getBiosUrls(appProps) {
    return [];
  }

  renderPauseScreen() {
    const { appProps, emulator } = this;
    if (emulator instanceof WasmPlayer) {
      return (
        <div role="dialog" aria-label="Game paused" style={{position:'fixed', inset:0, display:'grid', placeContent:'center', background:'black'}}>
          <button onClick={() => this.resume()}>Resume</button>
          <button onClick={() => this.exitFromPause()}>Exit game</button>
        </div>
      );
    }

    return (
      <EmulatorPauseScreen
        emulator={emulator}
        appProps={appProps}
        closeCallback={() => this.resume()}
        exitCallback={() => {
          this.exitFromPause();
        }}
        isEditor={this.isEditor}
        isStandalone={this.isStandalone}
      />
    );
  }

  render() {
    return (
      <Fragment>
        {super.render()}
        <div id="background"/>
      </Fragment>
    );
  }
}

export default App;

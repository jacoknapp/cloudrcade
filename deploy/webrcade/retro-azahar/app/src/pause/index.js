import React from 'react';
import { Component } from 'react';

import { GamepadControlsTab, KeyboardControlsTab } from './controls';

import {
  CustomPauseScreen,
  EditorScreen,
  GamepadWhiteImage,
  KeyboardWhiteImage,
  PauseScreenButton,
  Resources,
  SaveStatesEditor,
  SaveWhiteImage,
  NdsBackground,
  TEXT_IDS,
} from '@webrcade/app-common';

export class EmulatorPauseScreen extends Component {
  constructor() {
    super();
    this.state = {
      mode: this.ModeEnum.PAUSE,
      cloudEnabled: false,
      loaded: false,
      importingState: false,
      stateImportError: '',
    };
  }

  ModeEnum = {
    PAUSE: 'pause',
    CONTROLS: 'controls',
    STATE: 'state',
  };

  ADDITIONAL_BUTTON_REFS = [React.createRef(), React.createRef(), React.createRef()];
  stateFileInput = React.createRef();

  componentDidMount() {
    this.mounted = true;
    const { loaded } = this.state;
    const { emulator } = this.props;

    if (!loaded) {
      let cloudEnabled = false;
      emulator.getSaveManager().isCloudEnabled()
        .then(c => { cloudEnabled = c; })
        .finally(() => {
          this.setState({
            loaded: true,
            cloudEnabled: cloudEnabled
          });
        })
    }
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  importState = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || this.state.importingState) return;
    this.setState({ importingState: true, stateImportError: '' });
    try {
      await this.props.emulator.importAzaharState(file);
      if (this.mounted) this.props.closeCallback();
    } catch (error) {
      if (this.mounted) this.setState({ importingState: false, stateImportError: error.message });
    }
  };

  render() {
    const { ADDITIONAL_BUTTON_REFS, ModeEnum } = this;
    const { appProps, closeCallback, emulator, exitCallback, isEditor, isStandalone } = this.props;
    const { cloudEnabled, loaded, mode } = this.state;

    if (!loaded) {
      return null;
    }

    const additionalButtons = [
      <PauseScreenButton
        imgSrc={GamepadWhiteImage}
        buttonRef={ADDITIONAL_BUTTON_REFS[0]}
        label={Resources.getText(TEXT_IDS.VIEW_CONTROLS)}
        onHandlePad={(focusGrid, e) =>
          focusGrid.moveFocus(e.type, ADDITIONAL_BUTTON_REFS[0])
        }
        onClick={() => {
          this.setState({ mode: ModeEnum.CONTROLS });
        }}
      />,
    ];

    if (cloudEnabled) {
      additionalButtons.push(
        <PauseScreenButton
          imgSrc={SaveWhiteImage}
          buttonRef={ADDITIONAL_BUTTON_REFS[1]}
          label={Resources.getText(TEXT_IDS.SAVE_STATES)}
          onHandlePad={(focusGrid, e) =>
            focusGrid.moveFocus(e.type, ADDITIONAL_BUTTON_REFS[1])
          }
          onClick={() => {
            this.setState({ mode: ModeEnum.STATE });
          }}
        />
      );
    }
    additionalButtons.push(
      <PauseScreenButton
        imgSrc={SaveWhiteImage}
        buttonRef={ADDITIONAL_BUTTON_REFS[2]}
        label={this.state.importingState ? 'Loading state…' : 'Load Azahar State'}
        onHandlePad={(focusGrid, e) => focusGrid.moveFocus(e.type, ADDITIONAL_BUTTON_REFS[2])}
        onClick={() => {
          if (!this.state.importingState) this.stateFileInput.current.click();
        }}
      />
    );

    return (
      <>
        {mode === ModeEnum.PAUSE ? (
          <>
            <CustomPauseScreen
              appProps={appProps}
              closeCallback={closeCallback}
              exitCallback={exitCallback}
              isEditor={isEditor}
              isStandalone={isStandalone}
              additionalButtonRefs={cloudEnabled ? ADDITIONAL_BUTTON_REFS
                : [ADDITIONAL_BUTTON_REFS[0], ADDITIONAL_BUTTON_REFS[2]]}
              additionalButtons={additionalButtons}
            />
            <input type="file" accept=".cst" hidden ref={this.stateFileInput} onChange={this.importState} />
            {this.state.stateImportError && (
              <div className="azahar-state-import-error" role="alert">{this.state.stateImportError}</div>
            )}
          </>
        ) : null}
        {mode === ModeEnum.CONTROLS ? (
          <EditorScreen
            onClose={closeCallback}
            tabs={[
              {
                image: GamepadWhiteImage,
                label: Resources.getText(TEXT_IDS.GAMEPAD_CONTROLS),
                content: <GamepadControlsTab emulator={emulator} />,
              },
              {
                image: KeyboardWhiteImage,
                label: Resources.getText(TEXT_IDS.KEYBOARD_CONTROLS),
                content: <KeyboardControlsTab />,
              },
            ]}
          />
        ) : null}
        {mode === ModeEnum.STATE ? (
          <SaveStatesEditor
            emptyImageSrc={NdsBackground}
            emulator={emulator}
            onClose={closeCallback}
            showStatusCallback={emulator.saveMessageCallback}
          />
        ) : null}
      </>
    );
  }
}

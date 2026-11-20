import { H5PEditorUI } from '@lumieducation/h5p-react';
import { installH5PEditorLifecycleBridge } from '../../utils/h5pEditorLifecycle';

/** Application-owned compatibility for Lumi's asynchronous element teardown. */
export class CreateH5PEditorUI extends H5PEditorUI {
  private disposeEditorLifecycle?: () => void;

  componentDidMount() {
    // Install before the base class sets service callbacks and starts render.
    // The ordinary ref name is specific to the installed Lumi 10.0.4 class.
    const native = this as unknown as { h5pEditor: { current: HTMLElement | null } };
    this.disposeEditorLifecycle = installH5PEditorLifecycleBridge(native.h5pEditor.current);
    super.componentDidMount();
  }

  componentWillUnmount() {
    this.disposeEditorLifecycle?.();
    super.componentWillUnmount();
  }
}

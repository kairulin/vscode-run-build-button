# Run Build Button

Add status bar buttons in VS Code for package scripts:

- `Run Build` runs the configured build script, defaulting to `build`.
- `Run Dev` runs `dev` when it exists, or `Run Serve` runs `serve` when the project has no `dev` script.
- Running buttons switch to `Stop Build`, `Stop Dev`, or `Stop Serve` so you can terminate the task.
- Package manager detection supports `npm`, `pnpm`, and `yarn`.

## Extension Settings

- `runBuildButton.packageManager`
  - `auto`, `npm`, `pnpm`, or `yarn`
- `runBuildButton.script`
  - Build script name. Default: `build`
- `runBuildButton.args`
  - Extra build arguments. Example: `["--", "--mode", "production"]`
- `runBuildButton.terminalName`
  - Build task detail label. Default: `Run Build`
- `runBuildButton.devScript`
  - Dev/serve script name. Default: `auto`, which tries `dev` first and then `serve`
- `runBuildButton.devArgs`
  - Extra dev arguments. Example: `["--", "--host", "0.0.0.0"]`
- `runBuildButton.devTerminalName`
  - Dev/serve task detail label. Default: empty, which follows the detected script label such as `Run Dev` or `Run Serve`

## Usage

1. Open a workspace that contains `package.json`.
2. Click `Run Build`, `Run Dev`, or `Run Serve` in the VS Code status bar.
3. Click the same button again when it shows `Stop Build`, `Stop Dev`, or `Stop Serve` to terminate that task.

---

Made for personal and team productivity.

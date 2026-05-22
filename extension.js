const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const EXT_ID = 'runBuildButton';
const TASK_TYPE = 'run-build-button';

const ACTIONS = {
	build: {
		taskName: 'Build',
		runCommand: `${EXT_ID}.runBuild`,
		stopCommand: `${EXT_ID}.stopBuild`,
		defaultScript: 'build',
		scriptConfig: 'script',
		argsConfig: 'args',
		terminalNameConfig: 'terminalName',
		defaultTerminalName: 'Run Build',
		runText: '$(play) Run Build',
		stopText: '$(debug-stop) Stop Build',
		color: '#5e58adff',
		priority: 98
	},
	dev: {
		taskName: 'Dev',
		runCommand: `${EXT_ID}.runDev`,
		stopCommand: `${EXT_ID}.stopDev`,
		defaultScript: 'auto',
		fallbackScript: 'dev',
		autoScripts: ['dev', 'serve'],
		scriptConfig: 'devScript',
		argsConfig: 'devArgs',
		terminalNameConfig: 'devTerminalName',
		defaultTerminalName: '',
		color: '#2e7d32',
		priority: 97
	}
};

function activate(context) {
	const buttons = Object.fromEntries(
		Object.entries(ACTIONS).map(([key, action]) => [
			key,
			vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, action.priority)
		])
	);

	const state = {
		folder: null,
		build: { running: false, runningExecution: null },
		dev: { running: false, runningExecution: null }
	};

	const getConfig = () => vscode.workspace.getConfiguration(EXT_ID);

	const pickFolder = () => {
		const folders = vscode.workspace.workspaceFolders;
		if (!folders || !folders.length) return null;

		const activeUri = vscode.window.activeTextEditor?.document?.uri;
		if (activeUri) {
			const hit = vscode.workspace.getWorkspaceFolder(activeUri);
			if (hit) return hit;
		}

		return folders[0];
	};

	const hasPackageJson = (folder) => {
		if (!folder) return false;
		const pkg = path.join(folder.uri.fsPath, 'package.json');
		return fs.existsSync(pkg);
	};

	const readPackageJson = (folder) => {
		if (!folder) return null;
		const pkg = path.join(folder.uri.fsPath, 'package.json');

		try {
			return JSON.parse(fs.readFileSync(pkg, 'utf8'));
		} catch {
			return null;
		}
	};

	const detectPackageManager = (folder) => {
		const cfg = getConfig();
		const pm = (cfg.get('packageManager', 'auto') || 'auto').toLowerCase();
		if (pm !== 'auto') return pm;

		const root = folder?.uri?.fsPath;
		if (!root) return 'npm';

		if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
		if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
		if (fs.existsSync(path.join(root, 'package-lock.json'))) return 'npm';

		return 'npm';
	};

	const buildArgs = (script, extraArgs) => {
		const args = Array.isArray(extraArgs) ? extraArgs.filter(Boolean) : [];
		return ['run', script, ...args];
	};

	const getCommandLabel = (pm, script, args) => [pm, ...buildArgs(script, args)].join(' ').trim();

	const toTitleCase = (value) => value.slice(0, 1).toUpperCase() + value.slice(1);

	const resolveScript = (folder, action) => {
		const cfg = getConfig();
		const configuredScript = cfg.get(action.scriptConfig, action.defaultScript);
		if (configuredScript && configuredScript !== 'auto') return configuredScript;

		const scripts = readPackageJson(folder)?.scripts || {};
		const detectedScript = action.autoScripts?.find((script) => Object.hasOwn(scripts, script));
		return detectedScript || action.fallbackScript || action.defaultScript;
	};

	const getActionLabel = (action, script) => {
		if (action.autoScripts?.includes(script)) return toTitleCase(script);
		return action.taskName;
	};

	const ensureButtonVisibilityAndFolder = () => {
		const folder = pickFolder();
		state.folder = folder;

		if (!folder || !hasPackageJson(folder)) {
			Object.values(buttons).forEach((button) => button.hide());
			return false;
		}

		return true;
	};

	const render = () => {
		const ok = ensureButtonVisibilityAndFolder();
		if (!ok) return;

		const cfg = getConfig();
		const pm = detectPackageManager(state.folder);

		for (const [key, action] of Object.entries(ACTIONS)) {
			const button = buttons[key];
			const script = resolveScript(state.folder, action);
			const args = cfg.get(action.argsConfig, []);
			const labelCmd = getCommandLabel(pm, script, args);
			const label = getActionLabel(action, script);

			if (state[key].running) {
				button.text = `$(debug-stop) Stop ${label}`;
				button.tooltip = `Stop ${label}`;
				button.command = action.stopCommand;
				button.color = '#E53935';
			} else {
				button.text = `$(play) Run ${label}`;
				button.tooltip = labelCmd;
				button.command = action.runCommand;
				button.color = action.color;
			}

			button.show();
		}
	};

	const buildTask = (folder, key) => {
		const action = ACTIONS[key];
		const cfg = getConfig();
		const pm = detectPackageManager(folder);
		const script = resolveScript(folder, action);
		const args = cfg.get(action.argsConfig, []);
		const cmdArgs = buildArgs(script, args);
		const label = getActionLabel(action, script);
		const terminalName = cfg.get(action.terminalNameConfig, action.defaultTerminalName) || `Run ${label}`;
		const exec = new vscode.ShellExecution(pm, cmdArgs, { cwd: folder.uri.fsPath });
		const task = new vscode.Task(
			{ type: TASK_TYPE, task: label, action: key },
			folder,
			label,
			EXT_ID,
			exec
		);

		task.presentationOptions = {
			reveal: vscode.TaskRevealKind.Always,
			panel: vscode.TaskPanelKind.Dedicated,
			clear: false,
			showReuseMessage: true
		};
		task.detail = `${terminalName} (${pm} ${cmdArgs.join(' ')})`;

		return task;
	};

	const startTask = async (key) => {
		const ok = ensureButtonVisibilityAndFolder();
		if (!ok) {
			vscode.window.showWarningMessage('No package.json found in the current workspace.');
			return;
		}

		if (state[key].running) {
			render();
			return;
		}

		const folder = state.folder;
		if (!folder) return;

		const task = buildTask(folder, key);
		const exec = await vscode.tasks.executeTask(task);
		state[key].running = true;
		state[key].runningExecution = exec;
		render();
	};

	const stopTask = async (key) => {
		if (!state[key].running) {
			render();
			return;
		}

		try {
			if (state[key].runningExecution) {
				state[key].runningExecution.terminate();
			} else {
				const hit = vscode.tasks.taskExecutions.find((e) => {
					const definition = e.task?.definition;
					return definition?.type === TASK_TYPE && definition?.action === key;
				});
				if (hit) hit.terminate();
			}
		} finally {
			state[key].running = false;
			state[key].runningExecution = null;
			render();
		}
	};

	const runBuildCmd = vscode.commands.registerCommand(ACTIONS.build.runCommand, () => startTask('build'));
	const stopBuildCmd = vscode.commands.registerCommand(ACTIONS.build.stopCommand, () => stopTask('build'));
	const runDevCmd = vscode.commands.registerCommand(ACTIONS.dev.runCommand, () => startTask('dev'));
	const stopDevCmd = vscode.commands.registerCommand(ACTIONS.dev.stopCommand, () => stopTask('dev'));

	const endSub = vscode.tasks.onDidEndTaskProcess((e) => {
		const key = e.execution?.task?.definition?.action;
		if (!ACTIONS[key]) return;

		state[key].running = false;
		state[key].runningExecution = null;
		render();
	});

	const folderChangeSub = vscode.workspace.onDidChangeWorkspaceFolders(() => render());
	const editorChangeSub = vscode.window.onDidChangeActiveTextEditor(() => render());
	const packageJsonWatcher = vscode.workspace.createFileSystemWatcher('**/package.json');
	const packageJsonChangeSub = packageJsonWatcher.onDidChange(() => render());
	const fsSub = vscode.workspace.onDidCreateFiles(() => render());
	const fsSub2 = vscode.workspace.onDidDeleteFiles(() => render());
	const fsSub3 = vscode.workspace.onDidRenameFiles(() => render());
	const cfgSub = vscode.workspace.onDidChangeConfiguration((ev) => {
		if (ev.affectsConfiguration(EXT_ID)) render();
	});

	render();

	context.subscriptions.push(
		...Object.values(buttons),
		runBuildCmd,
		stopBuildCmd,
		runDevCmd,
		stopDevCmd,
		endSub,
		folderChangeSub,
		editorChangeSub,
		packageJsonWatcher,
		packageJsonChangeSub,
		fsSub,
		fsSub2,
		fsSub3,
		cfgSub
	);
}

function deactivate() {}

module.exports = { activate, deactivate };

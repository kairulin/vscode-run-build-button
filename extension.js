const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

/*
Command   = 使用者「要做什麼」
Setting   = 使用者「怎麼做」
Task      = VS Code「幫你做」
Terminal  = Task 的一種呈現方式
*/
const EXT_ID = 'runBuildButton';
const TASK_TYPE = 'run-build-button';
const TASK_NAME = 'Build';

function activate(context) {
	const btn = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 98);
	// 記住目前 extension 的狀態
	const state = {
		running: false, // 現在是不是正在 build
		runningExecution: null, // VS Code Task 的「執行實體」
		folder: null // 這次 build 是在哪個 workspace folder 跑的
	};
	// 設定的唯一入口
	const getConfig = () => vscode.workspace.getConfiguration(EXT_ID);

	const pickFolder = () => {
		const folders = vscode.workspace.workspaceFolders;
		if (!folders || !folders.length) return null;

		// 優先用目前正在編輯的檔案所在的 workspace folder
		const activeUri = vscode.window.activeTextEditor?.document?.uri;
		if (activeUri) {
			const hit = vscode.workspace.getWorkspaceFolder(activeUri);
			if (hit) return hit;
		}

		// 否則用第一個
		return folders[0];
	};

	const hasPackageJson = (folder) => {
		if (!folder) return false;
		const pkg = path.join(folder.uri.fsPath, 'package.json');
		return fs.existsSync(pkg);
	};

	const detectPackageManager = (folder) => {
		// 設定優先
		const cfg = getConfig();
		const pm = (cfg.get('packageManager', 'auto') || 'auto').toLowerCase();
		if (pm !== 'auto') return pm;

		// auto：看 lockfile
		const root = folder?.uri?.fsPath;
		if (!root) return 'npm';

		if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
		if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
		if (fs.existsSync(path.join(root, 'package-lock.json'))) return 'npm';

		// 沒 lockfile 就用 npm
		return 'npm';
	};
	// pm(package manager) = 'npm'
	// script = 'build'
	// extraArgs = ['--', '--mode', 'dev']
	// 輸出 ['run', 'build', '--', '--mode', 'dev']
	const buildArgsByPM = (pm, script, extraArgs) => {
		const args = Array.isArray(extraArgs) ? extraArgs.filter(Boolean) : [];
		// 一律使用 run <script>，兼容性最好
		return ['run', script, ...args];
	};

	// 把設定組成一行字，顯示在 tooltip 例如: pnpm run build -- --mode dev
	const getBuildCommandLabel = (pm, script, args) => {
		const full = [pm, ...buildArgsByPM(pm, script, args)].join(' ');
		return full.trim();
	};

	const ensureButtonVisibilityAndFolder = () => {
		const folder = pickFolder();
		state.folder = folder;

		if (!folder || !hasPackageJson(folder)) {
			btn.hide();
			return false;
		}
		return true;
	};

	const render = () => {
		const ok = ensureButtonVisibilityAndFolder();
		if (!ok) return;

		const cfg = getConfig();
		const pm = detectPackageManager(state.folder);
		// cfg.get(key, defaultValue) 讀取 package.json 設定檔的 runBuildButton.script，沒有就預設 runBuildButton.script: build
		const script = cfg.get('script', 'build');
		const args = cfg.get('args', []);
		const labelCmd = getBuildCommandLabel(pm, script, args);

		if (state.running) {
			btn.text = '$(debug-stop) Stop Build';
			btn.tooltip = '停止 build（終止 VS Code Task）';
			btn.command = `${EXT_ID}.stopBuild`;
			btn.color = '#E53935';
		} else {
			btn.text = '$(play) Run Build';
			btn.tooltip = `執行：${labelCmd}`;
			btn.command = `${EXT_ID}.runBuild`;
			btn.color = '#5e58adff';
		}

		btn.show();
	};

	const buildTask = (folder) => {
		const cfg = getConfig();
		const pm = detectPackageManager(folder);
		const script = cfg.get('script', 'build');
		const args = cfg.get('args', []);
		const terminalName = cfg.get('terminalName', 'Run Build');

		const cmdArgs = buildArgsByPM(pm, script, args);
		// 等於在終端機打： npm run build -- --mode dev
		const exec = new vscode.ShellExecution(pm, cmdArgs, { cwd: folder.uri.fsPath });

		const task = new vscode.Task({ type: TASK_TYPE, task: TASK_NAME }, folder, TASK_NAME, EXT_ID, exec);

		task.presentationOptions = {
			reveal: vscode.TaskRevealKind.Always,
			panel: vscode.TaskPanelKind.Dedicated,
			clear: false,
			showReuseMessage: true
		};

		// Task terminal 的顯示名稱（presentationOptions 不能直接改 terminal 名）
		// 但我們可以用 group / dedicated panel 讓它固定在一個面板。
		// 如果你真的要 terminal 名稱固定，通常要用 createTerminal；但那會失去「偵測結束」的可靠性。
		// 這裡以「可靠偵測結束」為主。
		task.detail = `${terminalName} (${pm} ${cmdArgs.join(' ')})`;

		return task;
	};

	const startBuild = async () => {
		const ok = ensureButtonVisibilityAndFolder();
		if (!ok) {
			vscode.window.showWarningMessage('目前 workspace 找不到 package.json，因此不顯示 Run Build。請先用 VS Code 開啟前端專案資料夾。');
			return;
		}

		if (state.running) {
			render();
			return;
		}

		const folder = state.folder;
		if (!folder) return;

		const task = buildTask(folder);

		// 註：executeTask 會回傳 TaskExecution（你可以 terminate）
		const exec = await vscode.tasks.executeTask(task);
		state.running = true;
		state.runningExecution = exec;
		render();
	};

	const stopBuild = async () => {
		if (!state.running) {
			render();
			return;
		}

		// 優先 terminate 我們記錄到的那個 execution
		try {
			if (state.runningExecution) {
				state.runningExecution.terminate();
			} else {
				// fallback：找同類 task execution 終止
				const hit = vscode.tasks.taskExecutions.find((e) => e.task?.definition?.type === TASK_TYPE);
				if (hit) hit.terminate();
			}
		} finally {
			// 真正的 running 狀態會在 onDidEndTaskProcess 事件同步修正
			// 這裡先樂觀更新 UI
			state.running = false;
			state.runningExecution = null;
			render();
		}
	};

	const runCmd = vscode.commands.registerCommand(`${EXT_ID}.runBuild`, startBuild);
	const stopCmd = vscode.commands.registerCommand(`${EXT_ID}.stopBuild`, stopBuild);

	// ✅ 偵測 build 結束：Task 結束事件
	const endSub = vscode.tasks.onDidEndTaskProcess((e) => {
		const isOurTask = e.execution?.task?.definition?.type === TASK_TYPE;
		if (!isOurTask) return;

		state.running = false;
		state.runningExecution = null;
		render();
	});

	// ✅ 只在 package.json 存在時顯示：監聽 workspace / editor / 檔案變動
	const folderChangeSub = vscode.workspace.onDidChangeWorkspaceFolders(() => render());
	const editorChangeSub = vscode.window.onDidChangeActiveTextEditor(() => render());

	// 如果使用者新建/刪除 package.json（或切換分支），也會反映
	const fsSub = vscode.workspace.onDidCreateFiles(() => render());
	const fsSub2 = vscode.workspace.onDidDeleteFiles(() => render());
	const fsSub3 = vscode.workspace.onDidRenameFiles(() => render());

	// ✅ 設定變動立即更新（packageManager/script/args/terminalName）
	const cfgSub = vscode.workspace.onDidChangeConfiguration((ev) => {
		if (ev.affectsConfiguration(EXT_ID)) render();
	});

	render();

	context.subscriptions.push(btn, runCmd, stopCmd, endSub, folderChangeSub, editorChangeSub, fsSub, fsSub2, fsSub3, cfgSub);
}

function deactivate() {}

module.exports = { activate, deactivate };

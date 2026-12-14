# Touch Board + Touchpad / Desktop Deck 开发任务书

> 给 Cursor Agent 与 Codex 6.3 的共同执行规范。版本：v1.0（开发计划）。
> 目标：在 Touch Board 原有 GNOME Shell 扩展上增加触摸板和手动全屏 Desktop Deck，保留原有键盘功能。第一阶段只在当前 PC 上开发、构建和调试，不连接或部署到平板。

## 1. 项目范围与不可变约束

- 上游：https://github.com/d3z-the-dev/touch-board
- 使用 `gh` 在用户当前 GitHub 账号下创建真正的 `touch-board` fork，保留 Git 历史、上游许可证及作者声明。不要先创建同名空仓库。
- 保留扩展 UUID：`touch-board@d3z-the-dev.github.io`，继续使用原有 `gnome-extensions prefs touch-board@d3z-the-dev.github.io` 设置入口。
- 继续采用原项目 GJS / GNOME Shell / St / Clutter 技术栈；优先通过 Mutter/Clutter 虚拟指针接口注入输入事件。不修改 GNOME Shell、Mutter、Linux 内核源码，不要求 root，不引入 `uinput` 守护进程、Qt、Flutter、Denial 或 Droidloom 依赖。
- 不重新实现原有键盘布局、键值映射、Fn、修饰键、IBus、主题、自动显示/隐藏逻辑。新增功能关闭时保持上游行为。
- 触摸板、全屏模式默认关闭；升级现有扩展时保留用户已有配置。
- 全屏 Desktop Deck 只手动启动、退出；不因外接显示器连接/断开自动切换，不实现 DeX 自动联动。
- 当前只在 PC（以实测发行版、架构、GNOME 版本和 Wayland 会话为准）工作。不得执行 ADB、fastboot、SSH 到平板、刷机、分区修改、平板软件安装。待 PC 阶段验收后由用户明确批准平板测试。
- 最终发布为独立可安装的 GNOME Shell 扩展 ZIP，能够在受支持的 GNOME 环境部署，而非绑定一加硬件。不能承诺未经测试的 GNOME 版本兼容性。

### 上游事实与参考

上游 README 当前说明：Compact 60%、Standard 75%、Full 100%；`src/` 是无需编译成二进制的 GJS；`make install` 安装扩展及编译 schema；`make lint`、`make pack` 分别执行 lint 和打包。上游文档标注 GNOME 46–51，实际开发时以固定提交的 `metadata.json` 和 PC 环境为准。Full 在 split 模式下会按上游规则回退到 Standard 的键位集合；本项目不得将其误报为完整 100% 分体键盘。

参考资料：
- 上游 README：https://github.com/d3z-the-dev/touch-board
- GNOME 扩展 prefs：https://gjs.guide/extensions/development/preferences.html
- Clutter 虚拟输入设备：https://gnome.pages.gitlab.gnome.org/mutter/clutter/class.VirtualInputDevice.html
- GNOME 扩展调试：https://gjs.guide/extensions/development/debugging.html
- GitHub CLI fork：https://cli.github.com/manual/gh_repo_fork

## 2. 两个 Agent 的职责

| 模块 | Cursor（UI / 集成负责人） | Codex 6.3（输入 / 测试负责人） |
|---|---|---|
| GitHub fork、初始化、基线固定 | 负责 | 只读核对 |
| prefs、GSettings schema | 负责 | 提供参数与接口建议 |
| 键盘与触摸板组合布局 | 负责 | 不修改 |
| Desktop Deck 全屏与手动切换 | 负责 | 审查输入状态清理 |
| 触摸板 UI 与事件采集 | 负责 | 定义事件契约、审查 |
| 虚拟指针后端 | 不修改 | 负责 |
| 多点触控状态机、手势与定时 | 不修改 | 负责 |
| 手势自动化测试与输入诊断 | 配合 UI 测试 | 负责 |
| 打包、合并、安装、回滚 | 负责 | 独立审查与复测 |

Cursor 是唯一 Git 初始化和集成负责人；Codex 不再创建 fork，不修改 Cursor 的 UI/prefs 文件，不操作 Cursor 的工作树。双方通过接口文档、Git commits 和测试记录协作，不共享正在编辑的文件。

## 3. 阶段 0：Cursor 建仓、确定 PC 基线（先完成再并行）

### 3.1 核对当前主机

```bash
pwd
uname -m
cat /etc/os-release
gnome-shell --version
printf 'session=%s\n' "$XDG_SESSION_TYPE"
gjs --version
command -v gh git make glib-compile-schemas gnome-extensions
node --version
npm --version
gnome-extensions info touch-board@d3z-the-dev.github.io
gh auth status
```

不要输出 token 或凭据。缺少工具或 gh 登录时说明具体缺项；由用户完成认证。不得擅自切换账号或覆盖现有仓库。记录是否有触摸屏和多个显示器，单显示器 PC 可以完成普通模式与全屏开关测试，但无法独立证明真实多点触摸和双屏体验。

### 3.2 使用 gh 创建 fork

从用户指定的工作目录开始；如果已经存在本地 `touch-board` 仓库，先检查其 `git status`、remote 与用户未提交改动，不能覆盖或删除。若账号下有同名仓库，先判断其是否为目标 fork；非目标 fork 时停止并报告冲突。

```bash
gh auth status
OWNER=$(gh api user --jq .login)
# 仅当目标 fork 不存在时执行：
gh repo fork d3z-the-dev/touch-board --clone=false
# 仅当本地目标目录不存在时执行：
gh repo clone "$OWNER/touch-board" touch-board
cd touch-board
gh repo view "$OWNER/touch-board" --json nameWithOwner,isFork,parent,defaultBranchRef
git remote -v
# 如果缺少 upstream，再执行：
# git remote add upstream https://github.com/d3z-the-dev/touch-board.git
git fetch upstream
```

确认 `origin` 是本人 fork，`upstream` 是原仓库；任何 push/PR 都只指向本人 fork。不要向上游发 PR，不 force-push，不自动开启 GitHub 发布。fork 为公开上游的正常公开 fork，不提交主机私有日志、账号信息或凭据。

确定并记录上游默认分支（目前文档显示 `master`，不要假设永远如此）及固定的 `BASE_SHA`：

```bash
git remote show upstream
git rev-parse HEAD
```

从确认的 upstream 提交创建 `feature/desktop-deck` 集成分支。把本任务书及确认后的 `docs/desktop-deck-contract.md`（接口、路径、验收标准）提交到此分支并 push。先在该基线验证原始键盘的安装状态、prefs 和打包；若上游已存在故障，记录为基线问题（尤其 Electron 自动弹出问题），不要将其混入本功能。

### 3.3 并行开发工作树

下列示例在主仓库中执行一次，假定集成分支已提交初始接口文件；实际路径根据 PC 工作区调整。

```bash
git worktree add -b feature/deck-ui ../touch-board-cursor feature/desktop-deck
git worktree add -b feature/deck-input ../touch-board-codex feature/desktop-deck
git worktree list
```

- Cursor 打开 `touch-board-cursor/`，分支 `feature/deck-ui`。
- Codex 打开 `touch-board-codex/`，分支 `feature/deck-input`。
- 主目录保留给集成分支 `feature/desktop-deck`。
- 工作树之间不复制/覆盖源码，不执行 `git reset --hard` 或 `git clean -fd`。如接口需改，先协调并提交契约变更，两边基于同一版本继续。
- 两个 Agent 可以并行进行源码检查、单测、lint 和打包，但同一 UUID 的安装目录是共享的，**禁止并行 `make install`**。实际 GNOME 会话安装/重登由 Cursor 串行安排。

## 4. 产品需求与状态定义（共同契约）

### 4.1 Preferences

保留原设置页及原命令：

```bash
gnome-extensions prefs touch-board@d3z-the-dev.github.io
```

在现有设置页添加 Touchpad / Desktop Deck 区域。以下 schema key 是建议的新名字，先检查上游是否存在命名冲突。

| 控件 | GSettings key | 默认 | 行为 |
|---|---|---|---|
| Enable Touchpad / 启用触摸板 | `touchpad-enabled` (boolean) | false | 开启后在原键盘下增加触摸板，关闭恢复原键盘 |
| Enable Desktop Deck / 启用全屏模式 | `desktop-deck-enabled` (boolean) | false | 允许手动进入 Desktop Deck；打开此开关本身不进入全屏 |
| Start / Exit Desktop Deck | 非持久运行状态 | inactive | prefs 按钮手动进入/退出，状态与运行时同步 |
| Touchpad sensitivity（可选） | `touchpad-sensitivity` (double) | 1.0 | 建议范围 0.5–2.0；不阻塞 MVP |

全屏模式的资格开关和 Start/Exit 按钮是两回事：后者才是执行操作。可在现有顶栏键盘菜单中增加手动入口（可选但推荐），并在全屏面板内提供始终可点的退出按钮。prefs 是独立进程，不能直接访问 Shell runtime 对象；建议用独立、临时的 GSettings 请求序号与运行状态作为桥接（或经论证采用轻量 D-Bus 接口）。若用 GSettings：请求须可重复触发、有确认状态、初始化时不重放陈旧请求；运行状态启动时重置为 inactive；不得把持久化的 active 值当作自动启动命令。若 Shell 扩展未运行，按钮应反馈失败或提示启用扩展。

建议状态规则：

| Touchpad | Desktop Deck enabled | 当前全屏 | 表现 |
|---|---|---|---|
| off | off | no | 原版键盘，无任何行为差异 |
| on | off | no | 现有 Layout + 底部触摸板 |
| on | on | no | 同上，可以按 Start 进入全屏 |
| on | on | yes | 全屏键盘 + 触摸板，手动 Exit 退出 |

为保持两个开关的独立语义，Desktop Deck enabled 在 Touchpad off 时可以保留其设置，但 Start 按钮禁用并提示先启用触摸板。全屏期间关闭任一开关应先退出全屏、释放指针状态，再按新的设置显示普通键盘。扩展重载、注销、锁屏后不能自动重新进入全屏。退出全屏后恢复进入前键盘的可见状态、布局及原有 Shell chrome/工作区行为（不要覆盖用户刚刚修改的永久键盘设置）。

### 4.2 布局组合

- Compact (60%)、Standard (75%)、Full (100%) 均使用上游真实键位定义与 UI 渲染器，不另写三套键盘。
- 普通模式为原键盘与触摸板上下组合；键盘上、触摸板下。组合高度受当前屏幕可用面积限制，合理保留原 Height 设置含义；若涉及重定义必须在 prefs 说明，不得静默改变原设定。
- 全屏模式为指定单块逻辑屏幕内的全屏 Shell actor；键盘靠上，触摸板居中靠下，两侧留掌托空间，可保留细小控制条及退出按钮。参考华为 MateBook Fold 的简洁虚拟键盘风格，复用 Touch Board Modern/Classic 主题，避免仿硬件金属反光妨碍可读性。
- 建议全屏纵向比例：键盘区约 55–65%，触摸板/掌托约 30–40%，控制与边距占其余部分。60% 键帽应最大，75% 保留功能行，100% 完整模式保留数字区和导航区。比例是 UI 建议，不是 Layout 60/75/100 的含义。
- split 保持上游规则，触摸板不与键帽重叠；若 MVP 尚不能支持某种 split 组合，明确禁用该组合或给出说明，不修改原 split 设置。
- 适配逻辑像素、缩放、屏幕大小和方向；不硬编码 3392×2400、设备节点或平板型号。
- Desktop Deck 由用户手动指定目标屏幕（推荐默认当前键盘所在屏幕，也可提供手动 monitor selector）。不能自动根据外屏连接改变模式。目标屏幕消失或屏幕锁定时安全退出是故障恢复，而不是外屏自动联动。单屏 PC 全屏会覆盖本屏应用，这是预期；验证输入可在普通模式或双屏条件下进行。

### 4.3 手势定义（MVP 必须全部实现）

| 功能 | 交互与要求 |
|---|---|
| 单指移动 | 触点相对位移映射为鼠标相对运动；按下时不跳到手指绝对坐标 |
| 左键 | 单指短点触发一次左键按下/释放；移动或长按后不得再产生 tap |
| 右键 | 双指短点触发右键；也提供可选 UI 左右键区便于调试 |
| 双击 | 两次符合 tap 条件的连续短点发出两次左键点击，让系统按双击规则识别；不要额外发送第三次点击 |
| 双指滚动 | 用两指质心位移生成连续垂直/水平滚动，含合理阈值；一指退出时重建基线，不得产生鼠标跳跃 |
| 拖动 | 双击后第二次触摸保持并移动，或长按后移动；左键保持按下直至最后相关触点抬起/取消 |
| 长按 | 单指静止达到阈值进入拖动准备/按下状态，抬起后释放；不同时定义为右键，避免歧义 |

长按和拖动的具体手势规则是本任务书的设计选择；后续可根据实际体验调整，但双方在实现前应遵守同一契约。建议默认 tap ≤ 200 ms、位移阈值 8 个逻辑像素、长按 500 ms、第二次 tap 间隔优先采用桌面双击设置（无法获取时 300 ms）；以实测调整，集中在一处配置。双指短点不能误触发两次单指点击，双击后第二次触摸保持不应额外重复 press/release。所有触点取消、隐藏、布局重建、退出、锁屏、禁用扩展时必须清理定时器和释放被持有的虚拟按键。

## 5. 技术架构及文件所有权

以下路径是**拟新增文件**，不是声称上游已有这些文件；Cursor 初始化时先实际列出 `src/` 并固定路径。必要改名先在契约中同步。

```text
touch-board/
├── src/
│   ├── extension.js                 # Cursor：最小化生命周期接入
│   ├── prefs.js / 现有 prefs 模块   # Cursor
│   ├── schemas/                     # Cursor：新增 schema keys
│   ├── stylesheet.css              # Cursor：触摸板和 deck 样式
│   └── lib/
│       ├── ...原有键盘模块          # Cursor：仅必要的布局连接
│       └── deck/
│           ├── touchpadView.js       # Cursor：St UI 与触摸事件采集
│           ├── desktopDeck.js        # Cursor：全屏/可见性/状态
│           └── input/
│               ├── gestureEngine.js # Codex：纯逻辑状态机
│               ├── pointerBackend.js# Codex：Clutter 虚拟指针
│               └── controller.js    # Codex：连接状态机与后端
├── tests/deck-input/                # Codex
├── docs/
│   ├── desktop-deck-contract.md      # Cursor 初始化，双方协调
│   ├── desktop-deck-ui.md            # Cursor
│   ├── desktop-deck-input.md         # Codex
│   └── pc-test-report.md            # Cursor 汇总，Codex 单独提供输入结果
└── Makefile / package.json          # Cursor：仅必要打包/测试入口修改
```

### 5.1 UI → 输入接口（建议冻结）

Codex 提供一个可实例化的 `TouchpadController`，Cursor 不访问其私有状态。契约示例（GJS ES module；最终签名写入共享 contract）：

```js
// 输入事件：逻辑像素；时间使用单调递增 ms；id 在一个触摸序列内稳定
controller.handleTouch({ type: 'begin',  id: 1, x: 120, y: 60, timeMs: 1000 });
controller.handleTouch({ type: 'update', id: 1, x: 125, y: 63, timeMs: 1016 });
controller.handleTouch({ type: 'end',    id: 1, x: 125, y: 63, timeMs: 1100 });
// type: begin | update | end | cancel
controller.setSensitivity(1.0);
controller.cancelAll(); // 幂等；释放已按下按键、清空触点和定时器
controller.destroy();   // 幂等；完全释放后端资源
```

UI 使用实际 Clutter 触摸序列对象映射稳定 ID，坐标来自同一坐标系；不能把所有触点压成一个鼠标坐标。若使用鼠标调试模式，必须显式隔离真实硬件鼠标事件与合成指针事件；不要让虚拟鼠标输出再次成为输入，造成无限循环。鼠标调试优先通过单独诊断入口/合成测试实现，不需要在发布版默认启用。UI 只消费触摸板区域的真实触摸事件，键盘区域继续由原键盘处理，不在全局 grab 物理触摸屏。

### 5.2 输入后端

- `gestureEngine.js` 不依赖 GNOME GI、显示服务器、真实时钟或权限；使用可注入 clock/timer 与输出 sink，Node 或合适的现有测试 runner 可运行。
- `pointerBackend.js` 在 GNOME Shell 运行时创建虚拟 `POINTER_DEVICE`，核对 PC 上实际 GJS typelib 暴露的 API、枚举、时间戳单位与 `notify_scroll_continuous` 参数，不凭旧示例推测签名。
- 输出接口建议为 `move(dx,dy)`、`button(button,pressed)`、`scroll(dx,dy,phase)`、`releaseAll()`、`destroy()`；gesture engine 只依赖该抽象。
- 优先使用 `notify_relative_motion`、`notify_button`、`notify_scroll_continuous`；如某版本不具备连续滚动，评估离散滚动降级并记录。事件时间使用兼容的单调微秒时间戳。按钮号必须通过实际 API 验证。
- Clutter 的虚拟指针不等同于真实硬件触摸板；MVP 只保证鼠标与滚动行为，不承诺系统级三/四指触摸板手势、压力感应或硬件振动。
- 后端创建失败时只禁用新增触摸板/全屏功能并提供可诊断错误，不能让原键盘崩溃。不要为规避问题修改系统源码或开放设备权限。

### 5.3 全屏与焦点

Cursor 负责采用非 modal 的 Shell actor/chrome，使其覆盖目标逻辑屏幕，但不 grab 全局键盘、鼠标或触摸设备。避免把全屏 deck 注册成永久 strut；普通模式遵循原键盘窗口抬升逻辑，全屏模式不将外屏编辑窗口错误地抬升。点击触摸板或键帽不得抢走外屏应用键盘焦点。用户从全屏退出必须有明确按钮和原有顶栏/独立快捷退出机制（若采用快捷键，必须可撤销且不吞掉正常应用按键）。锁屏时退出并禁止全屏覆盖锁屏；扩展禁用时恢复所有 Shell actor、signals、timers、keybinding、可见性和输入状态。不得持续注入或捕获全局键盘事件。

## 6. Cursor Agent 独立任务（可直接复制给 Cursor）

> 你是 Touch Board Desktop Deck 的 UI 和集成负责人。阅读本任务书并先执行第 3 节初始化，使用 gh 建立用户 fork，固定上游 SHA，在当前 PC 建立独立 Git worktree 并生成 contract。确认 Codex 已获得同一契约后，你只修改 prefs/schema、UI、布局、全屏状态、扩展生命周期及必要构建集成。保留 UUID、原有键盘与默认行为；实现三个 Layout + 触摸板、两个默认关闭的开关、手动 Start/Exit 及安全退出。不要开发手势状态机或虚拟指针后端，先使用 mock controller 完成 UI，再接入 Codex 模块。禁止自动外屏联动；禁止修改 GNOME/Mutter/Linux 源码；只在当前 PC 构建调试，不部署平板。完成后在 feature/deck-ui 提交、push 到本人 fork，提供 lint/pack、UI 测试、截图（真实截图或明确标注 mock）、已知问题及回滚说明。你负责最终合并，但必须在 Codex 交付并完成交叉审查后进行。不要把未验证的功能标记为通过。

Cursor 执行顺序：
1. 初始化与记录 PC 环境、上游基线、原 prefs/键盘状态。
2. 实现 GSettings 与 prefs 控件；运行 `glib-compile-schemas --strict --dry-run`（按真实 schema 目录调整）。
3. 实现 touchpad UI、现有 Layout 组合、临时 mock backend 接口，确保普通模式关闭不回归。
4. 实现 full-screen deck、手动按钮、退出、锁屏与显示变化安全处理。
5. 三个 Layout 的横屏/不同缩放 UI 验证，记录 UI 截图与缺陷。
6. 接入 Codex 的真实 controller（不要把 mock 留作默认运行后端），串行集成测试、打包和文档。

## 7. Codex 6.3 独立任务（可直接复制给 Codex）

> 你是 Touch Board Desktop Deck 的输入系统与测试负责人。等待 Cursor 提供 fork、固定 BASE_SHA、feature/desktop-deck 和 docs/desktop-deck-contract.md 后，只在 touch-board-codex 工作树的 feature/deck-input 分支开发。负责纯逻辑多点触控手势状态机、Clutter 虚拟指针适配器和 controller，完成单指移动、左键、右键、双击、双指滚动、拖动、长按，以及所有取消和资源释放逻辑。优先使用现有 GNOME Shell/GJS 接口，核对当前 PC 实际 API；不修改 GNOME/Mutter/Linux 源码，不新增 root/uinput daemon，不读取或独占整个触摸屏。编写可重复自动化测试、mock backend、输入诊断与兼容性说明，保证触点切换无跳变、不误点击、不粘键。只在当前 PC 开发与测试；不连接平板，不与 Cursor 同时安装同 UUID 扩展。不要修改 prefs、schema、UI、extension.js、Makefile 或其他 Cursor 所有文件；若需接口/构建改动，在 contract 中提出并由 Cursor 集成。交付 feature/deck-input 的 commits、测试命令与结果、限制及审查报告，并在最终集成后复测。

Codex 单测至少覆盖：
- 静止短点单击；移动后不点击；连续 tap 双击；长按阈值前/后；拖动过程中 press/release 恰好一次。
- 两指加入/离开、双指 tap、垂直/水平滚动、滚动后不误触右键、取消后无继续滚动。
- 重复 end/cancel、未知 ID、两个接触序列交错、非单调或异常时间、快速重启手势。
- 扩展隐藏/关闭/销毁时释放所有已按下按键，取消计时器，重复清理不抛异常。
- 使用虚拟时间与 mock sink 断言输出事件序列；不能仅依靠 sleep 或肉眼验证。

## 8. PC 优先测试、构建与调试

### 8.1 构建及诊断

GJS 扩展不是 C/C++ 工程；此处“编译”主要是 schema 编译、lint 与生成 ZIP。沿用上游实际 Makefile 目标。若存在 package lock，优先 `npm ci`，否则使用上游 `npm install`；先检查 npm scripts，不执行无关网络脚本。

```bash
# 在各自工作树内（不安装）
make lint
make pack
# 使用已确认的实际 schema 目录：
glib-compile-schemas --strict --dry-run src/schemas
# Codex 提供的测试入口（拟采用，确认后执行）：
node --test tests/deck-input/*.test.js
# 检查打包产物是否包含新增 JS、CSS、schema 等
ls -lh dist/
unzip -l dist/*.zip
```

如果路径、命令或工具不可用，按实际仓库修正并记录，不伪造测试结果。可优先尝试本机 GNOME Shell 支持的嵌套 Wayland 会话调试（具体参数以 `gnome-shell --help` 和版本文档为准）；嵌套会话的虚拟指针、多指和多屏能力可能与真实会话不同。最终在当前 PC 的真实 GNOME Wayland 会话串行验证。

安装前由 Cursor 备份当前用户扩展目录（确认实际路径）、记录扩展是否启用，并导出从 schema 确认的原 GSettings/dconf 设置。不能覆盖未备份的本地定制。安装和注销/重新登录会影响当前桌面；需用户知晓并安排，不强制杀死 GNOME Shell，不自动重启 PC。若 PC 使用 SSH 开发，prefs 与运行时测试需在正确的本地 GNOME 用户会话中完成。

```bash
# 仅在约定好的集成工作树、已备份且串行的真实 PC 测试时执行
make install
# Wayland 下更新后按上游说明注销并重新登录，再执行：
gnome-extensions info touch-board@d3z-the-dev.github.io
gnome-extensions prefs touch-board@d3z-the-dev.github.io
journalctl --user -b -o cat | grep -iE 'touch-board|JS ERROR'
```

若需回滚，先禁用 fork 扩展、恢复原扩展目录及对应设置（仅该 schema，不覆盖全局 dconf），重新登录并恢复原先启用状态。`make uninstall` 或 `gnome-extensions uninstall` 只能在确定是目标测试副本且已有备份时使用。由于 UUID 相同，上游扩展商店更新可能覆盖 fork；发布文档应提醒用户不要同时安装同 UUID 的两个版本。

### 8.2 PC 验收矩阵

每项记录 PASS / FAIL / NOT TESTED、实际 GNOME 版本、commit、证据与复现方法。

| ID | 验收项 | PC 阶段要求 |
|---|---|---|
| P01 | fork 来源、origin/upstream、许可证、固定 SHA | 必须通过 |
| P02 | 默认双开关关闭，原键盘自动/手动显示、Fn、组合键、输入法不退化 | 必须通过，按 PC 可用输入法验证 |
| P03 | prefs 新开关生效、关闭恢复原布局、重登不自动全屏 | 必须通过 |
| P04 | 60/75/100 Layout + Touchpad，键位符合上游，主题与缩放无重叠 | 必须通过 UI 检查 |
| P05 | 左右键、移动、双击、滚动、拖动、长按 | 必须通过自动化事件序列测试 |
| P06 | GNOME 实际虚拟指针移动、点击、滚动与释放 | 必须在 PC 真实会话验证；可用显式测试输入 |
| P07 | 真实单指/双指操作、同时键盘与触摸板、多点取消 | PC 有触屏才能实测；没有则标 NOT TESTED，不冒充通过 |
| P08 | 全屏手动 Start/Exit、关闭任一开关退出、无自动外屏切换 | 必须通过 |
| P09 | 外屏应用焦点保持、跨屏操作、显示器消失安全退出 | PC 有双屏才实测；无则 NOT TESTED |
| P10 | 禁用、锁屏、重复进入退出后无残留 actor/定时器/粘键 | 必须通过可用 PC 场景 |
| P11 | VS Code/终端手动打开键盘及原有快捷键可用 | 必须验证；自动唤出若上游已失败则单独记录 |
| P12 | lint、schema 检查、单测、pack、安装与回滚 | 必须通过 |

PC 无触屏时可以通过测试注入事件覆盖状态机及后端，但不能证明手指输入手感、硬件多点跟踪、防误触、平板缩放或真实双屏交互。单屏全屏时可通过退出后检查、测试 sink 或临时测试窗口验证输入；不要声称外屏焦点已经验证。

## 9. 集成、审查和发布

1. Cursor 与 Codex 分别完成本分支提交，记录 `git diff --stat`、`git status`、测试命令和结果；只 push 本人 fork 的各自分支。
2. Cursor 在集成分支先合并 input，再合并 UI（若双方共同确认另一顺序更合适，可调整）。仅集成负责人解决冲突，不默默改写另一方实现。
3. Codex 审查 Cursor 的输入事件采集、非 modal 焦点、清理和重复触发；Cursor 审查输入后端是否符合 UI 契约。问题回到各自分支修复，避免两 Agent 同时编辑相同文件。
4. 在集成分支重复第 8 节所有可执行测试，记录最终 SHA。只有强制项通过才提交 `v0.1.0-dev` 候选产物；真实触屏/双屏缺项列为待验证。暂不公开发布稳定版、不发上游 PR、不修改上游默认分支。
5. 交付 `dist/` 扩展 ZIP、SHA256 校验、README 更新、变更说明、真实 PC 验收报告、安装/卸载/回滚说明、平板部署待办。产物不需要针对 ARM64 重新编译 GJS 源码，但目标系统版本、GI 依赖与实际设备必须验证。

## 10. 平板阶段（当前明确不执行）

仅在 PC 候选版本达到验收门槛，用户查看结果并明确同意后，才在 OnePlus Pad 2 Pro 的 Ubuntu 上安装相同扩展 ZIP。届时验证真实触控、多指、60/75/100 布局、HiDPI、内屏全屏 Deck 与外屏应用焦点。仍然手动启停 Deck，不做外接显示器自动联动，不改内核或启动分区。

## 11. 当前不做的事项

Droidloom 部署、DenialOS、KDE、GNOME/Electron 自动弹键盘专项修复、外屏自动切换、三/四指系统手势、硬件振动反馈、掌托识别算法、刷机、内核构建、系统引导器。将发现的额外问题记录到独立 TODO，不扩大本期需求。

**最终判定：当前 PC 的可安装候选版本 + 全部必需手势逻辑 + 真实会话基础输入与开关验证 + 明确列出尚未实测的触摸屏/平板/双屏功能，才是本阶段完成。**

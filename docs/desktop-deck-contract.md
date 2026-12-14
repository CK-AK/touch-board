# Desktop Deck 接口契约

状态：已冻结，供 Cursor（`feature/deck-ui`）与 Codex（`feature/deck-input`）并行使用。
改接口必须先改本文件并提交到 `feature/desktop-deck`，两边再基于同一提交继续。不要同时编辑同一文件。

本阶段只在当前 PC 上开发、构建和调试。禁止 ADB、fastboot、SSH 到平板、刷机和把扩展装到平板。

## 1. 基线

| 项 | 值 |
|---|---|
| 日期 | 2026-12-14 |
| 主机 | x86_64，Ubuntu 24.04.5 LTS |
| 会话 | Wayland，`XDG_SESSION_TYPE=wayland`，非远程 |
| GNOME Shell | 46.0 |
| GJS | 1.80.2 |
| 上游 | https://github.com/d3z-the-dev/touch-board |
| 上游默认分支 | `master` |
| `BASE_SHA` | `d72d3c20accf459f0c50ab09c74d8e37127a3431` |
| Fork | https://github.com/CK-AK/touch-board （`isFork=true`，parent 为 `d3z-the-dev/touch-board`） |
| `origin` | `git@github.com:CK-AK/touch-board.git` |
| `upstream` | `https://github.com/d3z-the-dev/touch-board.git` |
| 扩展 UUID | `touch-board@d3z-the-dev.github.io` |
| 本地 HEAD 与 upstream/master、origin/master | 相同，工作区在建仓时干净 |
| 显示器 | 两台 27 英寸 3840×2160@60，缩放 1.5，逻辑尺寸 2560×1440。主屏 DP-4 在 (0,0)，副屏 DP-5 在逻辑 x=2560。没有内置屏 |
| 触控 | `/proc/bus/input/devices` 无触摸屏。键鼠为 Cherry USB 键盘和 Logitech G102 |
| 扩展安装状态 | `gnome-extensions info` 报告扩展不存在。未执行 `make install`，未注销 |
| Schema 干跑 | `glib-compile-schemas --strict --dry-run src/schemas` 通过 |
| 打包 | `make pack` 通过，产物 `dist/touch-board@d3z-the-dev.github.io.shell-extension.zip`（约 39K） |
| Lint | 系统没有 `node` / `npm`。用户目录将安装 Node.js 24 只用于 lint 和纯逻辑测试，不改系统包 |
| Electron 自动弹出 | 未安装扩展，标为 NOT TESTED。若后续复现，记为上游基线问题，不记入本功能回归 |

推送只到 `origin`（本人 fork）。不向上游提 PR，不 force-push，不发布 Release。

工作树（由 Cursor 创建，互不覆盖）：

| 路径 | 分支 | 谁用 |
|---|---|---|
| `/data/Games/touch-board` | `feature/desktop-deck` | 集成。先合并 input，再合并 UI |
| `/data/Games/touch-board-cursor` | `feature/deck-ui` | Cursor |
| `/data/Games/touch-board-codex` | `feature/deck-input` | Codex |

同一 UUID 的安装目录共享。禁止并行 `make install`。安装、注销和重新登录只由 Cursor 在集成阶段串行安排，且必须先备份。

## 2. 文件所有权

初始化时 `src/` 的实际布局如下。拟新增路径已按此固定。

```text
src/extension.js                         Cursor：生命周期接入
src/prefs.js                             Cursor
src/stylesheet.css                       Cursor
src/schemas/org.gnome.shell.extensions.touch-board.gschema.xml
                                         Cursor：只追加本契约中的 key
src/lib/bridge.js                        Cursor：仅键盘/触摸板叠放、全屏借出与抬窗高度
src/lib/panel.js                         Cursor：保留主键切换，增加次键菜单回调
src/lib/keyboard.js                      Cursor：仅增加可选的适配边界，默认路径与上游一致
src/lib/deck/keys.js                     Cursor
src/lib/deck/request.js                  Cursor：无 GI 的请求协议
src/lib/deck/layoutMath.js               Cursor：无 GI 的尺寸计算
src/lib/deck/mockController.js           Cursor：显式 mock，不是默认后端
src/lib/deck/disabledController.js       Cursor
src/lib/deck/controllerLoader.js         Cursor
src/lib/deck/touchpadView.js             Cursor
src/lib/deck/desktopDeck.js              Cursor
src/lib/deck/input/gestureEngine.js      Codex
src/lib/deck/input/pointerBackend.js     Codex
src/lib/deck/input/controller.js         Codex：导出 TouchpadController
tests/deck-ui/                           Cursor
tests/deck-input/                        Codex
docs/desktop-deck-ui.md                  Cursor
docs/desktop-deck-input.md               Codex
docs/pc-test-report.md                   Cursor 汇总，Codex 另交输入结果
package.json / eslint.config.js / Makefile
                                         Cursor：仅测试或打包入口需要时修改
```

Cursor 不创建、不修改 `src/lib/deck/input/` 与 `tests/deck-input/`。
Codex 不修改上表 Cursor 文件。需要改接口或构建入口时，只改本契约并留言，由 Cursor 集成。

原有键盘、Fn、修饰键、IBus、主题、自动显隐保持原模块。两个新开关都关闭时，运行路径必须与 `BASE_SHA` 一致：键盘仍是 `keyboardBox` 的直接子节点，`translation_y = -height`，不创建 stack，不加载虚拟指针。

`metadata.json` 的 UUID、`shell-version` 和 `session-modes` 保持不变。`version-name` 仍为 `0.2.2`，直到集成验收后再决定开发版本号。

## 3. GSettings

Schema id 与 path 不变：`org.gnome.shell.extensions.touch-board`，`/org/gnome/shell/extensions/touch-board/`。
已核对上游 key，没有 `touchpad-*` 或 `desktop-deck-*` 冲突。

持久设置（升级时沿用 GSettings 默认值，不改写用户已有 key）：

| Key | 类型 | 默认 | 范围 | 含义 |
|---|---|---|---|---|
| `touchpad-enabled` | boolean | false | | 在原键盘下方增加触摸板。关闭则回到原键盘 |
| `desktop-deck-enabled` | boolean | false | | 允许手动进入全屏。打开本身不进入全屏 |
| `touchpad-sensitivity` | double | 1.0 | 0.5–2.0 | 由 controller 在调用 `move` 前乘到相对位移 |
| `desktop-deck-monitor` | int | -1 | -1–32 | `-1` 表示当前键盘所在屏幕，否则为 `Main.layoutManager.monitors` 下标 |

运行桥（prefs 是独立进程）。这些值不是自动启动命令：

| Key | 类型 | 默认 | 格式 |
|---|---|---|---|
| `desktop-deck-request` | string | `''` | `serial:start` 或 `serial:exit`，serial 为十进制正整数 |
| `desktop-deck-ack` | string | `''` | `serial:ok`、`serial:rejected` 或 `serial:failed` |
| `desktop-deck-runtime` | string | `inactive` | `inactive`、`active`、`failed` |
| `desktop-deck-message` | string | `''` | 给人看的短状态，可为空 |
| `desktop-deck-session` | uint32 | 0 | 扩展 `enable` 时写成非 0，干净 `disable` 时写回 0 |

规则：

- 扩展 `enable` 时先把 `desktop-deck-runtime` 写成 `inactive`，清空 message，记下当前 request 的 serial 为已处理。不得重放启动前留下的 start。
- 即使磁盘上曾经是 `active`，启动后也不得进入全屏。锁屏、注销、重载、禁用后再启用同样不得自动进入。
- prefs 触发请求时先写好语义，再一次性写入 `desktop-deck-request`。serial 从当前值 +1，溢出后回到 1。`start` 与 `exit` 都递增，所以重复点击会再次触发。
- Shell 只处理 serial 大于已见 serial 的请求。`exit` 在未进入全屏时回 `ok` 并保持 `inactive`。重复 `start` 在已经 `active` 时回 `ok`，不重建界面。
- `desktop-deck-enabled` 为 false，或触摸板为 false，或目标屏幕不存在，或当前在锁屏 / `unlock-dialog`：拒绝 `start`，runtime 保持 `inactive`，ack 为 `rejected`，message 说明原因。
- 扩展未运行（session 为 0，或请求后约 1.5 秒没有对应 ack）时，prefs 提示启用扩展或重新登录，而不是静默失败。
- Shell 未运行时 prefs 不能调用 Shell 对象。只写 GSettings。

常量与解析放在 `src/lib/deck/keys.js` 和 `src/lib/deck/request.js`。`request.js` 不导入 `gi://`。

## 4. UI 到输入的控制器

Codex 在 `src/lib/deck/input/controller.js` 导出零参构造的 `TouchpadController`。Cursor 只调用下面的公开方法，不读私有状态。

```js
controller.handleTouch({type: 'begin', id: 1, x: 120, y: 60, timeMs: 1000});
controller.handleTouch({type: 'update', id: 1, x: 125, y: 63, timeMs: 1016});
controller.handleTouch({type: 'end', id: 1, x: 125, y: 63, timeMs: 1100});
controller.setSensitivity(1.0);
controller.cancelAll();
controller.destroy();
```

- `type` 只能是 `begin`、`update`、`end`、`cancel`。未知 type 必须忽略且不抛异常。
- `id` 在一次接触序列内稳定。真实触摸使用 `Clutter.EventSequence.get_slot()`。没有 sequence 的事件直接丢弃，禁止并成一个鼠标点。
- 调试用的左右键区使用大于等于 `100000` 的合成 id。左键区发送一次单指短点，右键区发送两个 id 的同时短点。这些事件不跟随真实鼠标移动。
- `x`、`y` 是触摸板 actor 本地坐标，逻辑像素，y 向下。同一序列使用同一坐标系。相对位移不得改写成屏幕绝对坐标。
- `timeMs` 是单调递增毫秒。UI 优先使用 Clutter 事件时间；事件时间为 0 时用 `Math.floor(GLib.get_monotonic_time() / 1000)`。
- `setSensitivity` 接受 0.5–2.0。Controller 在调用后端 `move` 之前把位移乘上该系数。手势状态机看到的是未缩放的触摸板位移。
- `cancelAll` 幂等：释放已按下的按钮，清空触点，取消定时器。
- `destroy` 幂等：先 `cancelAll`，再释放虚拟设备。重复调用不抛异常。
- 未知 id 的 update、end、cancel，以及重复 end，必须忽略且不抛异常。

加载规则在 `controllerLoader.js`：

1. `import('./input/controller.js')` 成功且导出 `TouchpadController` 时，使用 `new TouchpadController()`。这是唯一的默认运行后端。
2. 模块缺失或构造失败时，若环境变量 `TOUCH_BOARD_DECK_MOCK` 精确等于 `1`，使用 `MockTouchpadController`。mock 只记录调用，不注入指针。
3. 其他情况使用 `DisabledTouchpadController`。触摸板和全屏可以显示诊断信息，但不得让原键盘崩溃，也不得把 mock 当成默认后端。

## 5. 手势与指针后端（Codex）

`gestureEngine.js` 不导入 GNOME GI，不读显示器，不使用真实时钟。时钟和定时器由测试注入，输出写到 sink。

默认阈值集中在手势模块的一处配置：

| 名称 | 默认 |
|---|---|
| 短点最长时间 | 200 ms |
| 位移阈值 | 8 逻辑像素 |
| 长按 | 500 ms |
| 第二次短点间隔 | 能读到桌面双击设置时用该值，否则 300 ms |

必须实现：单指相对移动、单指短点左键、双指短点右键、两次短点构成双击且不发送第三次点击、双指质心滚动、长按后拖动、双击后按住拖动。长按不是右键。一指离开双指滚动时重建基线，不得跳变。双指短点不得拆成两次左键。拖动过程中左键按下和释放各一次。

后端抽象（手势引擎只依赖它）：

```js
move(dx, dy)
button(button, pressed)      // button: 'left' | 'right' | 'middle'
scroll(dx, dy, phase)        // phase: 'begin' | 'update' | 'end' | 'cancel'
releaseAll()
destroy()
```

本机 Mutter `Clutter-14` typelib（GNOME Shell 46.0）已核对，Codex 实现 `pointerBackend.js` 时以运行中的 typelib 为准，签名如下：

```text
notify_relative_motion(time_us: uint64, dx: double, dy: double)
notify_button(time_us: uint64, button: uint32, button_state: ButtonState)
notify_scroll_continuous(time_us: uint64, dx: double, dy: double,
                         scroll_source: ScrollSource, finish_flags: ScrollFinishFlags)
```

- 设备：`defaultSeat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)`。`POINTER_DEVICE` 值为 0。
- 时间：`GLib.get_monotonic_time()` 微秒，与 `time_us` 一致。
- 按钮：`Clutter.BUTTON_PRIMARY = 1`，`BUTTON_MIDDLE = 2`，`BUTTON_SECONDARY = 3`。状态为 `ButtonState.PRESSED` / `RELEASED`。
- 连续滚动存在。滚动源使用 `ScrollSource.FINGER`。更新阶段 `ScrollFinishFlags.NONE`（0）。结束阶段按实际轴设置 `HORIZONTAL`（1）和/或 `VERTICAL`（2）。不要为了 MVP 改用离散滚动，除非该符号在运行时缺失；若降级，写入 `docs/desktop-deck-input.md`。
- 不要用 `notify_absolute_motion` 跟随手指。`notify_touch_*` 可用，但 MVP 只承诺鼠标移动、点击和滚动，不承诺系统三指/四指手势。
- 创建失败时抛给 controller。Loader 会禁用新功能并保留键盘。不要改 GNOME、Mutter、内核，不要加 uinput 或 root 权限。

Codex 单测至少覆盖任务书第 7 节列出的序列，使用虚拟时间和 mock sink，命令：

```bash
node --test tests/deck-input/*.test.js
```

## 6. 布局与全屏（Cursor）

- Compact、Standard、Full 继续用 `rowsFor()` 和现有 `Keyboard`。不另写三套键帽。
- Full 且 split 时，上游 `rowsFor()` 回退到 Standard 键集。界面可以说明这一点，不得把它显示成完整 100% 分体键盘，也不得改写用户的 split 设置。
- 触摸板关闭：行为与上游一致。
- 触摸板打开、未全屏：`keyboardBox` 里用纵向 stack，键盘在上，触摸板在下，二者不重叠。`Height` 仍只决定键块，按较短边的百分比，不写回新值。窗口抬升高度改为键盘加触摸板。屏幕放不下时先压缩触摸板；高度仍不够则隐藏触摸板并给出说明，不覆盖键帽。
- 全屏：非 modal 的 top chrome，覆盖用户选定的那一块逻辑屏幕，`affectsStruts: false`。不 grab 全局键盘、鼠标或触摸设备。键盘在上方约 60% 区域（允许 55–65%），触摸板在下方掌托区居中，两侧留白。控制条上始终有退出按钮。比例是界面分配，不是 60/75/100 布局的含义。
- 全屏期间键盘的适配边界只影响本次绘制。退出后清除边界，`Height`、布局和进入前的显示状态（hidden / auto / pinned）按进入前恢复。
- 不因显示器连接或断开自动进入全屏。目标屏幕消失或锁屏时退出，这是故障恢复。
- 单屏全屏盖住本屏是预期。本机有两块屏幕，但当前还没有做跨屏焦点实测。
- 点击键帽或触摸板不得把键盘焦点拉到 Shell。新 actor 一律 `can_focus: false`。
- 触摸板只消费自己的 `touch-event`。鼠标在板面上的移动和点击忽略，避免虚拟指针回流。左右键区是独立按钮。
- 顶栏主键仍切换原键盘。次键打开 Desktop Deck 的开始/退出项。不新增会吞掉应用按键的全局快捷键。
- 关闭任一开关、退出、隐藏、布局重建、锁屏、禁用扩展时调用 `cancelAll`。禁用和销毁时再 `destroy`。

## 7. 验收记录（初始化时）

| ID | 结果 | 说明 |
|---|---|---|
| P01 | PASS | fork、origin、upstream、`BASE_SHA`、GPL-3.0-or-later 均已核对 |
| P02–P12 | NOT TESTED | 扩展尚未安装。Wayland 需要注销后才会加载，本阶段不强制注销，不部署平板 |

后续结果写入 `docs/pc-test-report.md`。未实测的触屏和跨屏焦点保持 NOT TESTED，不得标成通过。

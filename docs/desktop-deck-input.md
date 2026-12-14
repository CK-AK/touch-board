# Desktop Deck 输入实现与 PC 测试报告

2026-12-14 · `feature/deck-input` · 实现和测试提交 `3fd682e325a03475f11bf39ba7f55a2af9fd1736`
上游基线 `d72d3c20accf459f0c50ab09c74d8e37127a3431`，契约提交 `f386588`。

## 验收范围

本机为 Ubuntu 24.04.5 LTS x86_64、Wayland、GNOME Shell 46.0、Mutter 46.2、Clutter-14、GJS 1.80.2、Node.js 24.24.0。未安装扩展，未重启 Shell，未向日常桌面注入事件，未连接平板。

| 项目 | 结果 | 证据和边界 |
|---|---|---|
| P05 事件序列 | PASS | Node 测试 28/28，含虚拟时间、模拟输出和模拟 GI 的参数断言 |
| 独立 Mutter 虚拟指针 | PASS | 独立无头 Wayland 会话连续 3 次收到相对移动、两次左键、右键、连续双轴滚动、长按拖动和取消释放。结束标志有下述限制 |
| P06 登录桌面的虚拟指针 | NOT TESTED | 需 Cursor 在集成后安排真实 Shell 会话验证，尤其检查滚动停止行为 |
| P07 真实触摸 | NOT TESTED | 本机输入设备列表没有触摸屏 |
| P09 跨屏焦点、P10 Shell 生命周期 | NOT TESTED | 已测控制器重复清理，尚未验证 UI 退出、锁屏和禁用路径 |
| P12 静态检查与打包 | PASS（仅输入分支） | lint、metadata、schema 干跑、打包及 ZIP 完整性通过。安装和回滚未执行 |

输入分支尚无 UI 入口。P02–P04、P08、P11 及最终候选包由集成阶段验收。

## 如何复测

在工作树根目录运行。Node 24 用于开发测试，扩展运行时不需要 Node。首次安装 lint 依赖使用 `npm install --ignore-scripts --no-audit --no-fund --no-package-lock`。

```bash
node --test tests/deck-input/*.test.js
bash tests/deck-input/headless.sh
make lint
node scripts/validate-metadata.mjs
glib-compile-schemas --strict --dry-run src/schemas
make pack
unzip -t dist/*.zip
unzip -Z1 dist/*.zip
sha256sum dist/*.zip
```

本次输入分支 ZIP 的 SHA256 为 `f308dccab7f2f47facd401272a449587d66af5c6e36164a9cfd7d012635385ea`。包内有 `lib/deck/input/` 三个 JS 文件、原有 CSS 和 schema，无测试文件。该校验值仅标识本次本机构建。

### 无头会话诊断

脚本在私有 D-Bus 会话和临时运行目录中启动 GJS 与 Mutter，使用一块 1024×768 虚拟屏。确认 `is_headless()` 后才构造真实控制器。脚本默认使用本机的 `/usr/lib/x86_64-linux-gnu/mutter-14`，可通过 `MUTTER_LIBDIR` 指定库目录。其他 GNOME 版本未测。

三次观测结果一致，以下为一次输出。移动记录为 x、y、左键是否按住，按钮正数为按下、负数为释放，滚动记录为 dx、dy、来源、结束标志。

```json
{"motions":[[46,31,false],[49,37,true]],"buttons":[1,-1,1,-1,3,-3,1,-1],"scrolls":[[0.800000011920929,0.800000011920929,2,0],[0,0,2,0]]}
```

**滚动结束标志仍需联调。** 在模拟设备上已验证，单轴结束传 1 或 2，双轴结束传 3，更新传 0。在本机 Mutter 的 stage 上能收到来源为 FINGER 的连续滚动和最后的零位移事件，但 `get_scroll_finish_flags()` 读回 0。脚本对此打印 NOTE。尚不能据此确认客户端收到轴停止通知。请在可水平和垂直滚动的应用中分别验证抬指、取消和立即反向滚动。

本机 D-Bus 和 ICC 文件监视曾提示 inotify 资源不足，独立会话也没有 gnome-session。未修改系统限制。测试以实际接收的事件断言和进程退出码为准。

## 接口和行为

- 唯一入口为 `src/lib/deck/input/controller.js` 的 `new TouchpadController()`。按[冻结契约](desktop-deck-contract.md)调用 `handleTouch`、`setSensitivity`、`cancelAll` 和 `destroy`。导入模块不创建设备。
- `gestureEngine.js` 使用事件的毫秒时间和注入的单次定时器。单指移动累计到 8 个逻辑像素时输出完整相对位移，之后逐次输出差值。灵敏度限制在 0.5–2.0，仅缩放移动。抬指坐标也参与判定。
- 200 ms 内的单指短点产生一对左键事件。双击产生两对，由桌面识别。第二次触摸与上次抬指的间隔取构造时的 Clutter 双击设置，本机为 400 ms，读不到时用 300 ms。第二次触摸移动达到阈值即按下左键拖动。
- 单指静止满 500 ms 按下左键。超过短点时间但未达到长按时间就静止抬起，不点击。拖动中可换指，最后一指抬起或取消时释放。
- 两指短点在最后一指离开时发出一次右键。任一指越过位移阈值会取消右键候选。质心达到阈值开始连续滚动，一指离开即结束，余指按自己的当前位置继续移动。第三指打断滚动后等待全部抬起。
- 未知事件、重复开始、未知触点和重复结束均忽略。已知触点取消、序列内时间倒退或数据异常会清空手势、计时器和按键。销毁后忽略迟到事件。
- `pointerBackend.js` 使用原有 `defaultSeat()`、虚拟 POINTER_DEVICE 和单调微秒时间。已对照本机 typelib 核实相对位移、按钮 1/2/3 和连续滚动签名。设备创建失败或缺少连续滚动方法时向 loader 抛错，不切换为离散滚动。

## 交给 Cursor 的集成审查

本次实现相对契约基线仅新增 3 个输入模块和 5 个测试文件，共 960 行。提交后 `git status --short` 为空。没有变更契约或 Cursor 所有文件。审查时 `feature/deck-ui` 与 `feature/desktop-deck` 均仍在 `f386588`，尚无已提交的 UI 接入代码可交叉审查。

1. 确认默认关闭时不会实例化控制器。构造失败应显示诊断并保留键盘，显式 mock 仅供调试。
2. 检查 `touch-event` 的 slot、actor 本地坐标、毫秒时间和取消事件。无 sequence 时丢弃。验证合成左右键区只发一组短点，虚拟指针回到按钮区域时不会递归触发。
3. 检查所有退出、隐藏、设置关闭、布局重建、目标屏消失和锁屏路径都调用 `cancelAll()`。禁用扩展时销毁控制器，异步加载晚于退出时也要释放实例。
4. 在拖动和滚动中分别执行上述清理，确认无粘键、无迟到长按、原应用仍有焦点。复测非 modal 全屏与真实桌面，按最终合并 SHA 重跑上面的命令和 UI 测试。

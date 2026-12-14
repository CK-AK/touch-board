# PC test report

日期：2026-12-14。分支：`feature/deck-ui`。主机：Ubuntu 24.04.5，GNOME Shell 46.0，Wayland，x86_64。两台 2560×1440 逻辑屏，无触摸屏。

| ID | 结果 | 证据 |
|---|---|---|
| P01 | PASS | 初始化提交已核对 fork、origin、upstream 和 `BASE_SHA` `d72d3c20accf459f0c50ab09c74d8e37127a3431` |
| P02 | NOT TESTED | 扩展未安装。Wayland 需要注销后才加载，本次不注销 |
| P03 | NOT TESTED | 同上。开关默认值已在 schema 中设为 false |
| P04 | NOT TESTED | 布局组合有代码和尺寸单测，没有会话截图 |
| P05 | NOT TESTED | 手势序列属于 Codex 的 `tests/deck-input` |
| P06 | NOT TESTED | 虚拟指针后端尚未接入 |
| P07 | NOT TESTED | 本机没有触摸屏 |
| P08 | NOT TESTED | 全屏逻辑已实现，未在会话中开关 |
| P09 | NOT TESTED | 本机有两块屏幕，但未在会话中验证焦点或热插拔 |
| P10 | NOT TESTED | 禁用、锁屏和重复进出未在会话中执行 |
| P11 | NOT TESTED | 未打开 VS Code 或终端做手动键盘验证。Electron 自动弹出仍是上游基线缺口 |
| P12 | PARTIAL | `make test-ui`、`make lint`、schema 干跑和 `make pack` 在本分支执行。未安装，未做回滚 |

未安装命令：`make install`。未连接平板。

# Desktop Deck UI

Cursor 在 `feature/deck-ui` 上实现的界面。输入状态机和虚拟指针不在本分支；`src/lib/deck/input/controller.js` 由 Codex 提供。

## 开关都关闭时

不创建 stack，不加载虚拟指针。键盘仍是 `keyboardBox` 的直接子节点，位置算法与上游相同。

## 普通模式

`touchpad-enabled` 为 true 时，键盘在上、触摸板在下。`height` 仍只决定键块，不会被写回。窗口抬升使用键盘加触摸板的高度。剩余高度不足 72 逻辑像素时隐藏触摸板，并在 message 里说明，不覆盖键帽。

Compact、Standard、Full 继续用上游 `Keyboard` 和 `rowsFor()`。Full 加 Split 时标题说明键集回退到 Standard，不修改用户的 split 值。

## 全屏

只有 `desktop-deck-request` 的新 serial `start` 会进入全屏。打开 Enable Desktop Deck 不会进入。启动时把 runtime 写成 `inactive`，并忽略启动前已经存在的请求。

全屏 actor 是非 modal 的 top chrome，`affectsStruts` 为 false，不 grab 全局设备。控制条上有 Exit。键盘区约占剩余高度的 60%，触摸板在掌托区居中。退出、锁屏、目标屏幕消失、关闭任一开关都会先 `cancelAll`，再恢复进入前的显示状态。

顶栏主键仍切换原来的键盘。右键打开开始/退出菜单。没有新增全局快捷键。

## 输入

默认加载 `TouchpadController`。文件缺失或构造失败时使用 `DisabledTouchpadController`，键盘继续可用，message 为 `Pointer controller is not installed`。只有 `TOUCH_BOARD_DECK_MOCK=1` 才使用 mock，mock 不注入指针。

触摸板把 Clutter 触摸序列的 slot 原样交给 controller。没有 sequence 的事件丢弃。板面上的鼠标移动和点击不转成触摸。Left / Right 按钮发送 id 大于等于 100000 的短点，坐标固定，不跟随鼠标。

## 本轮没有做的验证

扩展没有安装进当前会话，因为 Wayland 需要注销后才加载，本阶段不强制注销，也不连接平板。因此没有界面截图。真实触屏、跨屏焦点和虚拟指针移动都还是 NOT TESTED。

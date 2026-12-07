# Magpie 会话归档

在网关电脑运行：

    magpie plugin add https://github.com/Zephyrlux/magpie-device-archive.git
    magpie gateway-key list
    magpie plugin options magpie-device-archive '{"keyIds":["ID-A","ID-B"],"people":{"ID-A":"金阳","ID-B":"金阳"},"projects":{"/Users/example/code/VegaOne":"VegaOne","D:/code/VegaOne":"VegaOne"}}'

已安装可用 magpie plugin update magpie-device-archive。将示例 ID 换为网关密钥 ID，按需编辑人名、项目路径。同一人使用多个密钥可映射到同一个名字。每个人需要独立密钥。没有映射时使用密钥名称和客户端上报的 cwd。projects 按原始路径精确匹配。

## 浏览

下载 [viewer.html](https://raw.githubusercontent.com/Zephyrlux/magpie-device-archive/main/viewer.html) 并在网关电脑用 Chrome 或 Edge 打开。选择服务账号的 ~/.magpie-device-archive 文件夹，即可按人、项目、会话展开，再点请求或回复查看原始内容。macOS 选目录可按 Command+Shift+G 输入路径。查看器在本地运行，重新选择目录可刷新。它是独立页面。

项目路径缺失时归入“未识别项目”。没有会话 ID 时每个事件独立展示。旧格式记录仍可打开，因缺少项目信息会列在“未识别项目”。归档只包含启用后所选密钥的请求及 Magpie 实际投递的回复通知，流式中断或通知缺失可能造成回复不完整。内容以本地明文保存。

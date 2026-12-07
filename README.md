# Magpie 多电脑会话归档

在运行 Magpie 的网关电脑上直接安装，再配置每台电脑的密钥 ID：

    magpie plugin add https://github.com/Zephyrlux/magpie-device-archive.git
    magpie gateway-key list
    magpie plugin options magpie-device-archive '{"keyIds":["电脑A的密钥ID","电脑B的密钥ID"]}'

每台电脑单独创建并使用一个网关 key。列表里填 ID 字符串，不填密钥原文。默认列表为空。需要支持异步请求和回复钩子以及 ctx.key 的 Magpie 版本。

在网关服务运行账号的 ~/.magpie-device-archive 下按密钥 ID、会话两级目录浏览，文件名含时间和 request 或 reply。每条 JSON 都有设备名和 payload 原文。没有会话 ID 的事件单放在 unknown-session，不能可靠区分同一设备上的多个聊天。请求有时包含之前多轮历史。并发请求和回复按事件独立保存，不按到达时间猜测配对。

只归档启用后的流量。回复为宿主尽力投递的完成通知，文件保存通知提供的全部字段。中断、超时、宿主截断或丢弃的内容无法补齐。对话和工具内容在本地明文保存，文件仅限服务账号读写。停用可运行 magpie plugin off magpie-device-archive。

验收时从两台电脑分别新开聊天，发送不同标记并各追问一轮，在各自密钥目录中检查 request 和 reply 的内容。

ezBookkeeping 家庭定制版 Windows x64

1. 将所有文件解压到一个新目录。用新目录试跑可保留旧版文件和原有账本。
2. 双击 start-family.cmd。保持窗口开着，用电脑浏览器访问 http://127.0.0.1:8081/mobile。
3. 第一次使用时在网页创建测试账号，添加一个人民币账户及支出分类。可在首页打开「截图记账」和「家庭统计」。
4. 测试时只用虚构账单。启动脚本默认只监听本机。iPhone 局域网访问需要单独配置。
5. 备份和升级前先停止程序，备份 data 和 storage 两个目录及自定义 conf。data 包含账本和用于签发令牌的密钥文件，备份请私下保管。

截图识别由 Tesseract.js 和 Tesseract.js-core 提供，授权文本见 OCR-LICENSES 目录。
简体中文及英文模型来自 https://github.com/naptha/tessdata，底层模型来自 https://github.com/tesseract-ocr/tessdata_best。

# Evacuation Mission｜極速撤離行動

繁體中文的國小六年級速率合作遊戲。一至四位學生從霧港島出發，探索 3D 城市、取得交通工具、護送居民，在指揮官帶領下共同撤離。

**[正式遊戲](https://evacuation-mission.onrender.com)　·　[教師指揮中心](https://evacuation-mission.onrender.com/teacher)　·　[學生集合區](https://evacuation-mission.onrender.com/student)　·　[健康檢查](https://evacuation-mission.onrender.com/health)**

## 開課

1. 教師在 [Render 環境變數](https://dashboard.render.com/web/srv-dc7eb6nlot8c739cqb30/env) 查看 TEACHER_KEY。前往教師入口輸入授權碼並建立房間。
2. 分享畫面上的學生加入連結。一至四名學生以暱稱、角色和六位房碼加入。當天出席的學生到齊後，教師按「開始任務」。開場後保留原名冊供斷線重連。
3. 學生用 WASD／方向鍵移動、拖曳轉視角、E 互動。觸控用虛擬搖桿。老師可切換階段、暫停、觀戰、發放資源、調整難度、派題、協助解卡。
4. 師生可在入口選擇「最低（僅需 CPU）」、「省電 3D」或「標準 3D」。課中學生從右上角「設定」切換，老師從指揮中心頂端切換。選擇會依角色儲存在自己的瀏覽器。
5. 老師在「全班事件」選擇情境，點「發布給全班」。學生從原地按 E 或「回報事件」讀取調度任務，作答前可看見用途及回報結果。
6. 全隊至少護送一位居民，且每位學生完成最終調度，才能共同撤離。課末匯出學習紀錄。

| 文件 | 內容 |
|---|---|
| [教室手冊](docs/classroom.md) | 七階段的 40 分鐘帶課腳本、玩家操作、指揮台與差異化教學 |
| [題庫](docs/question-bank.md) | 144 題的類型、難度、出題規則、評量口徑 |
| [遊戲研究](docs/game-research.md) | 開發商來源、可借鑑機制與課堂取捨 |
| [Game Design Document](docs/game-design.md) | 核心循環、霧港島、時間與合作勝負 |
| [技術架構](docs/architecture.md) | 伺服器權威、數值比例、資料、持久化與部署 |
| [測試報告](docs/test-report.md) | 自動化驗收、正式環境實測與限制 |

## 開發、驗證及更新

使用 Node.js 22 以上版本，執行 npm ci、npm run build 及 npm test。啟動前在本機環境設定私有 TEACHER_KEY，再執行 npm start。預設本機網址為 http://localhost:3000，PORT 可覆寫。預設以 Canvas 2D 繪製第三人稱場景，省電與標準 3D 使用同源提供的 Three.js 和 WebGL 2。音效預設關閉。

瀏覽器測試腳本使用 Python Playwright 與 Chromium，環境變數 GAME_URL、TEACHER_KEY、CHROMIUM_PATH 可設定目標。用新建立的測試房間執行 python scripts/browser-smoke.py。測試結束會清除該測試房間。

更新 main 後會自動部署至相同的免費 Render Web Service。正式免費方案未配置持久磁碟，服務重啟可能遺失房間；請避開上課時段更新，課末先匯出 CSV。瀏覽器一般斷線／重新整理可恢復同一場仍存在的房間。WEB 版本不收集攝影機、麥克風或桌面影像。

## 版本

- 0.1 提供固定公開網址、準備中狀態、教師與學生入口及 /health。
- 1.0 加入四人權威同步、立體城市、八種步行與搭乘方式、十二種道具、動態圈域、居民護送、全隊接駁、教師控制及學習歷程。

- 1.1 教學與驗收更新：個別錯答換算線索、明確道具獲取提示、觸控搖桿測試，以及可針對指定正式 commit 執行的五端回測。

- 1.2 公車與封橋加入依即時路況產生的現場調度任務。3D 引擎改用同源壓縮發行檔，減少首次載入的 JavaScript。

- 1.2.1 支援 1～4 人上課及單人完整撤離。首頁英文標題依文字欄寬調整，窄螢幕將 3D 全景移至標題下方。

- 1.3.0 首次進入預設 CPU 畫質。角色、載具、觀戰與地圖依模擬時間逐幀補間。「減少動態」仍保留平順位移。個人直升機可飛越河流與矮屋，遇到高樓需繞行，GPS 和 ETA 依可安全飛行的航線計算。全隊自動接駁機在屋頂上方飛行。

- 1.4.0 七種全班事件由老師發布。學生依通報回報，老師可查看完成進度；全隊接駁機由老師派遣。

# Evacuation Mission｜極速撤離行動

國小六年級「速率」多人合作遊戲。第一階段提供固定入口與網站健康檢查，教師開房及學生連線尚在準備中。

| 路徑 | 用途 |
|---|---|
| `/` | 課堂簡報連結入口 |
| `/teacher` | 教師入口與開放狀態 |
| `/student` | 學生入口與開放狀態 |
| `/health` | 回傳服務狀態、版本及部署 commit |

## 執行與測試

使用 Node.js 22 以上版本，執行 `npm ci`、`npm test`、`npm run build`，再執行 `npm start`。本機預設 http://localhost:3000。服務監聽 `0.0.0.0` 並讀取 `PORT`。

## 部署

Render 使用同一個免費 Node Web Service，來源為本儲存庫的 main 分支。設定收錄於 render.yaml。後續版本更新沿用同一服務，簡報網址可持續使用。

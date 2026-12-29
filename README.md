# 飛鏢出手動作分析（測試版）

選一段側面錄影，在自己的手機或電腦上分析飛鏢出手，比較三鏢有多一致。影片不會上傳。

- 手肘角度：架鏢、回拉、放鏢
- 軌跡：手腕、手肘、肩膀、飛鏢，可以勾選
- 飛鏢飛行：飛行弧線和鏢身方向，判讀翹鏢翼、翹鏢頭、順向飛行（手機要固定，鏢靶也要入鏡）
- 輸出影片：真人畫面加標記，或只有骨架和軌跡的黑底影片（黑底骨架每段骨頭的長度固定，看的是角度和動作）。被身體擋住或沒入鏡的部位不畫
- 介面：中文、English、日本語

網址：https://bioboy0818-lang.github.io/darts-analyzer/

骨架偵測使用 [MediaPipe](https://github.com/google-ai-edge/mediapipe)，開啟網頁時從 jsDelivr 和 Google 下載。

使用人數由 [Abacus](https://abacus.jasoncameron.dev) 計算：每台裝置第一次分析成功時加 1，不會送出影片或分析結果。

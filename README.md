# 螢幕錄影工具 Pro（Screenrecorder）

適合教學示範、簡報解說與課程錄製。臨時錄製可直接開啟線上版，長時間錄課或需要原生 MP4／MKV 錄影時可下載桌面進階版。

## 選擇版本

| 平台 | 開啟或下載 | 使用方式 |
| --- | --- | --- |
| 線上版 | [開啟螢幕錄影工具](https://harmonica80.github.io/Screenrecorder/) | 在瀏覽器選擇螢幕、視窗或分頁，錄完後下載影片 |
| Windows 10／11 x64 | [進階版 0.3.3 · 免安裝 EXE](https://github.com/harmonica80/Screenrecorder/releases/download/advanced-v0.3.3/Screenrecorder-Pro-Advanced-0.3.3-Portable.exe) | 下載後執行 |
| Mac · Apple 晶片（M 系列） | [進階版 0.3.3 · ARM64 DMG](https://github.com/harmonica80/Screenrecorder/releases/download/advanced-v0.3.3/Screenrecorder-Pro-Advanced-0.3.3-Mac-arm64.dmg) | macOS 14.2 以上，開啟 DMG 後將程式拖到「應用程式」 |
| Mac · Intel | [進階版 0.3.3 · x64 DMG](https://github.com/harmonica80/Screenrecorder/releases/download/advanced-v0.3.3/Screenrecorder-Pro-Advanced-0.3.3-Mac-x64.dmg) | macOS 14.2 以上，安裝方式同上 |

[正式版發布說明](https://github.com/harmonica80/Screenrecorder/releases/tag/advanced-v0.3.3) · [SHA-256 校驗碼](https://github.com/harmonica80/Screenrecorder/releases/download/advanced-v0.3.3/SHA256SUMS.txt) · [歷史版本](https://github.com/harmonica80/Screenrecorder/releases)

Mac 使用者可從「蘋果選單 → 關於這台 Mac」查看晶片或處理器。Mac 版採本機簽署，尚未取得 Apple Developer ID 簽章與公證，macOS 可能阻擋開啟。Windows 免安裝檔未使用發行者憑證簽署。請從本專案下載，確認檔案來源後再使用。

## 進階版 0.3.3 更新重點

- **錄影檔保護**　即使手動選到同名檔案，也會自動編號另存。若錄影中斷，下次啟動時發現可用的暫存影片，會詢問是否嘗試復原。復原結果可能不完整或缺少聲音，請先保留暫存資料。
- **剪輯操作**　影片預覽移到時間軸上方，依用途分組顯示預覽、裁切、分割與完整影片處理按鈕。大型影片會略過波形分析，仍可剪輯。
- **攝影機與音訊**　改善快速切換攝影機時的畫面更新。Mac 若在錄影開始後 5 秒仍未收到已啟用音源的資料，會顯示提醒。
- **錄影設定**　姓名牌預設關閉。麥克風維持預設勾選，啟用「儲存上次錄影設定」時會保留您的選擇。

### 線上版同步更新

開始錄影前，若已勾選系統音訊卻未取得音軌，可選擇繼續或重新分享。停止後請等到「錄製完成」再下載。輸出選取區段會一併套用音量調整，也可以在處理中取消輸出。

### 0.3.2 更新重點

修正 Windows 與 Mac 進階版的下載連結。檢查更新後，按「開啟版本下載頁」即可前往 [README 的下載表格](https://github.com/harmonica80/Screenrecorder/blob/main/README.md)。

### 0.3.1 更新重點

- **五種介面語言**　首次啟動跟隨系統語言，可從右上角的地球圖示切換繁體中文、简体中文、English、日本語或 한국어。切換立即生效，下次啟動會保留選擇。未支援的系統語言預設顯示英文。
- **縮小啟動視窗**　Windows 和 Mac 預設以 1100 × 720 開啟，仍可手動放大或最大化。
- **修正 Mac 特定視窗錄影**　錄影前依位元率估算容量，開始後再顯示視窗與輸出尺寸，避免預先讀取視窗資訊失敗時誤報權限問題。

## 桌面進階版快速開始

1. 選擇整個螢幕、應用程式視窗或自訂範圍。啟用麥克風後，可先選擇裝置並測試收音 5 秒。測試只顯示音量，不儲存音檔。
2. 需要子母畫面時，先開啟攝影機，調整位置、大小、姓名牌及背景效果。浮水印可另行開啟。
3. 選擇 MP4 或 MKV。一般教學可從 H.264、30 fps、長邊上限 1920 像素開始。需要看清小字時，可提高解析度或框選示範區域。
4. 指定儲存資料夾或開始時選擇位置。按「開始擷取」並選取來源，使用自訂範圍時再拖曳框選。預覽區的容量卡可按 × 收合，按「顯示容量」重新展開。
5. 停止錄影後等候封裝完成，再播放或剪輯。快速輸出可保留原始影像編碼，切點可能受關鍵影格限制。精準剪輯會重新編碼，也能匯出 WebM。

### 錄影設定與空間

- 桌面版使用 Rust 原生錄影核心，支援 H.264／H.265、系統聲音、麥克風、暫停續錄及可自訂快捷鍵。原生錄影期間不顯示即時螢幕回放。
- 長邊上限可選 4096、2560、1920 或 1280 像素，依比例縮小。影像位元率、幀率與畫面變化都會影響檔案大小。
- 容量卡預估會預留暫存音訊與影片封裝空間。即使收合仍會提醒低容量。磁碟不足時程式會嘗試提前停止並儲存，重要課程請先試錄並保留充足空間。

### 平台差異

- **Windows** 支援 GPU 框選擷取，並可自動偵測 NVIDIA、Intel、AMD 硬體編碼器，無法使用時改用 CPU。「人像清晰（自動 GPU）」會嘗試使用內建的 DirectML 模型處理去背、背景模糊與換背景。無法啟動或持續過慢時會切回內建 CPU 模型，也可手動選擇 CPU。
- **Mac** 透過 ScreenCaptureKit 擷取畫面，使用 VideoToolbox 編碼。首次使用請至「系統設定 → 隱私權與安全性」允許螢幕與系統音訊錄製，以及需要的麥克風和相機權限。變更後請按 ⌘Q 結束程式再重開。

## 隱私與限制

錄影畫面與音訊在本機處理。檢查更新會連線 GitHub，選用 RVM 等特效可能需要下載模型。線上版的音訊來源、錄影格式與儲存能力依瀏覽器而異。請確認錄製授權，並在關閉網頁前保存影片。

## 原始碼與建置

- [線上版](https://github.com/harmonica80/Screenrecorder/tree/main)
- [Windows 進階版](https://github.com/harmonica80/Screenrecorder/tree/advanced-rust-phase1) · [Windows 建置與測試流程](https://github.com/harmonica80/Screenrecorder/blob/advanced-rust-phase1/.github/workflows/rust-preview.yml)
- [Mac 進階版](https://github.com/harmonica80/Screenrecorder/tree/advanced-mac-preview) · [Mac 建置與測試流程](https://github.com/harmonica80/Screenrecorder/blob/advanced-mac-preview/.github/workflows/mac-preview.yml)

目前維護線上版與桌面進階版。舊版輕量版已停止維護，歷史發行檔仍保留。

## 授權與致謝

網站說明與介面文字採用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hant)，程式原始碼採用 [GPL-3.0-only](LICENSE)。FFmpeg、MediaPipe、ONNX Runtime、DirectML 與模型等第三方元件依各自授權使用。

參考 [小黃老師嘿技術：2026 螢幕錄影工具 Pro](https://jamespolik.pixnet.net/blog/posts/875565960578027685)，由述文老師持續改版。

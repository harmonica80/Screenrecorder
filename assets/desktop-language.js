(() => {
// Keep Traditional Chinese as the source text. Each row: zh-CN, en, ja, ko.
const messages = {
  "完全本地端運行，保護您的隱私": ["本地运行，保护隐私","Processed locally","ローカル処理でプライバシーを保護","기기에서만 처리"],
  "錄製設定": ["录制设置","Recording settings","録画設定","녹화 설정"],
  "自訂您的畫面、音訊與攝影機來源。": ["选择画面、音频和摄像头来源。","Choose screen, audio and camera sources.","画面、音声、カメラを選択します。","화면, 오디오 및 카메라를 선택하세요."],
  "預設錄製模式": ["默认录制模式","Capture source","録画対象","녹화 대상"],
  "🖥️ 整個螢幕桌面": ["🖥️ 整个屏幕","🖥️ Entire screen","🖥️ 画面全体","🖥️ 전체 화면"],
  "🪟 特定應用程式視窗": ["🪟 指定应用窗口","🪟 Application window","🪟 アプリのウィンドウ","🪟 앱 창"],
  "🌐 特定瀏覽器分頁": ["🌐 浏览器标签页","🌐 Browser tab","🌐 ブラウザーのタブ","🌐 브라우저 탭"],
  "錄影進階設定": ["录制高级设置","Advanced settings","録画の詳細設定","고급 녹화 설정"],
  "檔案命名、編碼品質與快速鍵": ["文件名、编码质量和快捷键","File names, encoding and shortcuts","ファイル名、画質、ショートカット","파일 이름, 인코딩 및 단축키"],
  "展開": ["展开","Expand","開く","펼치기"],
  "預設錄影影片儲存位置": ["默认录制保存位置","Recording folder","録画の保存先","녹화 저장 폴더"],
  "讀取中…": ["读取中…","Loading…","読み込み中…","불러오는 중…"],
  "選擇資料夾": ["选择文件夹","Choose folder","フォルダーを選択","폴더 선택"],
  "改為每次詢問": ["每次询问","Ask every time","毎回確認","항상 묻기"],
  "指定後直接儲存；同名檔案自動加編號，不會覆蓋。": ["自动保存，重名文件自动编号，原文件不会被覆盖。","Saves directly. Duplicate names are numbered to avoid overwriting files.","自動保存します。同名の場合は番号を追加し、上書きを防ぎます。","자동 저장합니다. 같은 이름이면 번호를 붙여 덮어쓰기를 방지합니다."],
  "進階版錄影與影片輸出": ["高级版录制与视频输出","Recording and export","録画と書き出し","녹화 및 내보내기"],
  "Rust 原生錄影": ["Rust 原生录制","Rust native recording","Rust ネイティブ録画","Rust 네이티브 녹화"],
  "錄影核心": ["录制引擎","Recorder","録画エンジン","녹화 엔진"],
  "錄影解析度": ["录制分辨率","Resolution","録画解像度","녹화 해상도"],
  "原始畫質（長邊上限 4096）": ["原画质（长边最多 4096）","Original (long edge ≤ 4096)","元の画質（長辺最大 4096）","원본 (긴 변 최대 4096)"],
  "高畫質（長邊上限 2560）": ["高画质（长边最多 2560）","High (long edge ≤ 2560)","高画質（長辺最大 2560）","고화질 (긴 변 최대 2560)"],
  "標準畫質（長邊上限 1920）": ["标准（长边最多 1920）","Standard (long edge ≤ 1920)","標準（長辺最大 1920）","표준 (긴 변 최대 1920)"],
  "低解析度（長邊上限 1280）": ["低分辨率（长边最多 1280）","Low (long edge ≤ 1280)","低解像度（長辺最大 1280）","저해상도 (긴 변 최대 1280)"],
  "編碼加速": ["编码加速","Encoding acceleration","エンコード支援","인코딩 가속"],
  "自動偵測硬體編碼，無可用裝置時使用 CPU": ["自动检测硬件，不可用时使用 CPU","Auto (hardware, then CPU)","自動（ハードウェア優先、次に CPU）","자동 (하드웨어 우선, 이후 CPU)"],
  "CPU 軟體編碼": ["CPU 软件编码","Software (CPU)","ソフトウェア（CPU）","소프트웨어 (CPU)"],
  "螢幕幀率": ["录制帧率","Frame rate","フレームレート","프레임 속도"],
  "目標位元率": ["目标码率","Target bitrate","目標ビットレート","목표 비트 전송률"],
  "依輸出畫質": ["按输出画质","Match quality","出力画質に合わせる","출력 화질에 맞춤"],
  "節省空間 · 3 Mbps": ["节省空间 · 3 Mbps","Compact · 3 Mbps","容量優先 · 3 Mbps","용량 절약 · 3 Mbps"],
  "標準 · 6 Mbps": ["标准 · 6 Mbps","Standard · 6 Mbps","標準 · 6 Mbps","표준 · 6 Mbps"],
  "高畫質 · 12 Mbps": ["高画质 · 12 Mbps","High · 12 Mbps","高画質 · 12 Mbps","고화질 · 12 Mbps"],
  "高動態 · 20 Mbps": ["高速运动 · 20 Mbps","Fast motion · 20 Mbps","動きの多い映像 · 20 Mbps","빠른 움직임 · 20 Mbps"],
  "極致流暢 · 30 Mbps": ["极致流畅 · 30 Mbps","Ultra smooth · 30 Mbps","滑らかさ優先 · 30 Mbps","매우 부드럽게 · 30 Mbps"],
  "自訂": ["自定义","Custom","カスタム","사용자 지정"],
  "可錄製整個螢幕、視窗或框選範圍，支援系統音訊與指定麥克風。畫面依比例縮小，不放大。請在錄影前拖曳子母畫面並設定姓名牌與浮水印。錄製期間位置固定，不顯示即時預覽。原始背景使用 Windows 原生攝影機。背景特效僅處理攝影機畫面，會增加運算負擔。WebM 可在剪輯區匯出。音訊暫存每小時每個立體聲來源約需 0.7 GB。": ["可录制屏幕、窗口或选区，支持系统音频和指定麦克风。按比例缩小，不放大。录制前设置画中画、姓名牌和水印，录制时位置固定，无实时预览。原始背景使用 Windows 原生摄像头，特效仅处理摄像头画面，会增加负载。可在编辑区导出 WebM。每路立体声音频每小时约需 0.7 GB 临时空间。","Record a screen, window or region with system audio and a selected mic. Video scales down only. Set camera position, name tag and watermark before recording. Positions stay fixed without live preview. The original background uses the Windows camera directly. Effects process only the camera and add load. Export WebM in the editor. Reserve 0.7 GB per stereo source per hour for temporary audio.","画面、ウィンドウ、範囲をシステム音声と選択したマイクで録画できます。縮小のみ対応。カメラ位置、名札、透かしは録画前に設定してください。録画中は位置固定でプレビューはありません。元の背景では Windows カメラを直接使い、エフェクトはカメラ映像のみを処理し負荷が増えます。WebM は編集画面から出力できます。ステレオ音源ごとに毎時約 0.7 GB の一時領域が必要です。","화면, 창, 영역을 시스템 소리와 선택한 마이크로 녹화합니다. 비율을 유지하며 축소만 합니다. 녹화 전에 카메라 위치, 이름표, 워터마크를 설정하세요. 녹화 중 위치는 고정되며 실시간 미리 보기는 없습니다. 원본 배경에서는 Windows 카메라를 직접 사용합니다. 효과는 카메라에만 적용되며 부하가 늘어납니다. 편집기에서 WebM을 내보낼 수 있습니다. 스테레오 음원당 시간당 약 0.7 GB의 임시 공간이 필요합니다."],
  "錄影方式": ["录制方式","Recording mode","録画方法","녹화 방식"],
  "即時儲存所選格式（預設）": ["即时保存所选格式（默认）","Save directly (default)","直接保存（既定）","바로 저장 (기본)"],
  "先錄 WebM，停止後再轉檔": ["先录 WebM，停止后转换","Record WebM, then convert","WebM 録画後に変換","WebM 녹화 후 변환"],
  "錄影格式": ["录制格式","Recording format","録画形式","녹화 형식"],
  "WebM（即時錄影保留原編碼）": ["WebM（保留编码）","WebM (keep codec)","WebM（元のコーデック）","WebM (코덱 유지)"],
  "影片編碼": ["视频编码","Video codec","映像コーデック","비디오 코덱"],
  "預設（MP4：H.264；MKV 即時：保留原編碼）": ["默认（MP4 用 H.264，MKV 保留原编码）","Default (MP4 H.264, MKV copy)","既定（MP4 H.264、MKV コピー）","기본 (MP4 H.264, MKV 복사)"],
  "H.264（相容性佳）": ["H.264（兼容性好）","H.264 (compatible)","H.264（互換性重視）","H.264 (호환성)"],
  "H.265／HEVC（節省空間，較耗 CPU）": ["H.265／HEVC（节省空间，CPU 负载高）","H.265 / HEVC (smaller, CPU intensive)","H.265 / HEVC（容量小、CPU 負荷大）","H.265 / HEVC (용량 절약, CPU 부하 증가)"],
  "H.265 使用軟體編碼，支援 MP4／MKV；播放相容性依裝置而異，檔案大小仍取決於內容與畫質。MKV 無損封裝會保留原編碼，不套用此選項。": ["H.265 使用软件编码，支持 MP4 和 MKV。兼容性因设备而异，大小取决于内容和画质。MKV 无损封装保留原编码。","H.265 uses software encoding for MP4 and MKV. Playback varies by device. Size depends on content and quality. Lossless MKV keeps the source codec.","H.265 は MP4 と MKV のソフトウェア処理です。再生は機器、容量は内容と画質に依存します。無劣化 MKV は元のコーデックを保持します。","H.265는 MP4 및 MKV에 소프트웨어 인코딩을 사용합니다. 재생은 기기에 따라, 크기는 내용과 화질에 따라 다릅니다. 무손실 MKV는 원본 코덱을 유지합니다."],
  "輸出畫質": ["输出画质","Output quality","出力画質","출력 화질"],
  "平衡": ["均衡","Balanced","バランス","균형"],
  "高畫質": ["高画质","High quality","高画質","고화질"],
  "較小檔案": ["较小文件","Smaller file","サイズ優先","작은 파일"],
  "使用「先錄 WebM」時，停止後自動轉為所選格式": ["先录 WebM 时停止后自动转换","Convert WebM on stop","停止後に WebM を自動変換","중지 후 WebM 자동 변환"],
  "錄影檔案命名": ["录制文件命名","File naming","ファイル名の形式","파일 이름 형식"],
  "雙位數編號": ["两位数编号","Two digits","2 桁の連番","두 자리 번호"],
  "日期＋雙位數編號": ["日期＋两位数编号","Date + two digits","日付＋2 桁の連番","날짜 + 두 자리 번호"],
  "錄影檔案編號": ["录制文件编号","File number","ファイル番号","파일 번호"],
  "檔名預覽：": ["文件名预览：","File name: ","ファイル名：","파일 이름: "],
  "錄影編碼與品質": ["录制编码与质量","Codec and quality","コーデックと画質","코덱 및 화질"],
  "錄影快速鍵": ["录制快捷键","Keyboard shortcuts","録画ショートカット","녹화 단축키"],
  "點選欄位後，直接按下新的按鍵組合": ["点击输入框后按下新的组合键","Click a field and press the new shortcut.","欄を選び、新しいキーを押してください。","입력란을 클릭하고 새 단축키를 누르세요."],
  "開始錄影": ["开始录制","Start recording","録画開始","녹화 시작"],
  "暫停／繼續": ["暂停／继续","Pause / resume","一時停止／再開","일시 정지 / 재개"],
  "停止錄影": ["停止录制","Stop recording","録画停止","녹화 중지"],
  "影片浮水印": ["视频水印","Watermark","透かし","워터마크"],
  "開啟後會合成到影片，增加運算負擔。錄製快速移動的畫面時建議關閉。": ["水印合成会增加负载，快速运动画面建议关闭。","Watermarks add processing load. Turn off for fast motion.","透かしは負荷が増えます。動きの速い映像ではオフを推奨します。","워터마크는 부하를 높입니다. 움직임이 빠르면 끄세요."],
  "收合": ["收起","Collapse","閉じる","접기"],
  "類型": ["类型","Type","種類","유형"],
  "錄影日期＋時間": ["录制日期和时间","Date and time","録画日時","녹화 날짜 및 시간"],
  "自訂文字": ["自定义文字","Custom text","テキスト","사용자 텍스트"],
  "PNG 圖片": ["PNG 图片","PNG image","PNG 画像","PNG 이미지"],
  "大小": ["大小","Size","サイズ","크기"],
  "小": ["小","Small","小","작게"],
  "中": ["中","Medium","中","보통"],
  "大": ["大","Large","大","크게"],
  "浮水印文字": ["水印文字","Watermark text","透かし文字","워터마크 문구"],
  "不透明度：": ["不透明度：","Opacity: ","不透明度：","불투명도: "],
  "位置": ["位置","Position","位置","위치"],
  "水平邊距 %": ["水平边距 %","Horizontal %","横余白 %","가로 여백 %"],
  "垂直邊距 %": ["垂直边距 %","Vertical %","縦余白 %","세로 여백 %"],
  "左上": ["左上","Top left","左上","왼쪽 위"],
  "上中": ["顶部居中","Top center","上中央","위쪽 가운데"],
  "右上": ["右上","Top right","右上","오른쪽 위"],
  "左中": ["左侧居中","Middle left","左中央","왼쪽 가운데"],
  "正中": ["正中","Center","中央","가운데"],
  "右中": ["右侧居中","Middle right","右中央","오른쪽 가운데"],
  "左下": ["左下","Bottom left","左下","왼쪽 아래"],
  "下中": ["底部居中","Bottom center","下中央","아래쪽 가운데"],
  "右下": ["右下","Bottom right","右下","오른쪽 아래"],
  "錄製系統聲音": ["录制系统声音","System audio","システム音声を録音","시스템 소리 녹음"],
  "電腦播放的音樂或會議聲音": ["电脑播放的音乐或会议声音","Audio from music or meetings","音楽や会議などの再生音","음악이나 회의 소리"],
  "錄製麥克風": ["录制麦克风","Microphone","マイクを録音","마이크 녹음"],
  "加入您的語音旁白解說": ["添加语音解说","Include your narration","ナレーションを追加","내 목소리 추가"],
  "選擇麥克風": ["选择麦克风","Choose microphone","マイクを選択","마이크 선택"],
  "系統預設麥克風": ["系统默认麦克风","Default microphone","既定のマイク","기본 마이크"],
  "開啟網路攝影機": ["开启摄像头","Enable webcam","カメラをオンにする","웹캠 켜기"],
  "子母畫面可拖曳定位。開啟攝影機會增加運算負擔，不使用時請關閉。": ["拖动画中画调整位置。摄像头会增加负载，不用时请关闭。","Drag to position the camera. Turn it off when unused to reduce load.","ドラッグで位置を調整できます。負荷軽減のため、使わない時はオフにしてください。","드래그하여 위치를 조절하세요. 부하를 줄이려면 사용하지 않을 때 끄세요."],
  "選擇網路攝影機": ["选择摄像头","Choose webcam","カメラを選択","웹캠 선택"],
  "系統預設攝影機": ["系统默认摄像头","Default camera","既定のカメラ","기본 카메라"],
  "攝影機品質": ["摄像头画质","Camera quality","カメラ画質","카메라 화질"],
  "標準（720p／30fps）": ["标准（720p／30fps）","Standard (720p/30 fps)","標準（720p/30fps）","표준 (720p/30fps)"],
  "高畫質（1080p／30fps）": ["高画质（1080p／30fps）","High (1080p/30 fps)","高画質（1080p/30fps）","고화질 (1080p/30fps)"],
  "流暢（720p／60fps）": ["流畅（720p／60fps）","Smooth (720p/60 fps)","滑らか（720p/60fps）","부드럽게 (720p/60fps)"],
  "實際輸入": ["实际输入","Actual input","実際の入力","실제 입력"],
  "尚未開啟": ["尚未开启","Off","オフ","꺼짐"],
  "錄影前倒數": ["录制前倒计时","Countdown","録画前のカウントダウン","녹화 전 카운트다운"],
  "關閉後，選完分享來源就直接錄影": ["关闭后选好来源立即录制","When off, recording starts on selection.","オフの場合は選択直後に録画します。","끄면 선택 즉시 녹화합니다."],
  "倒數秒數": ["倒计时秒数","Duration","秒数","시간"],
  "子母畫面樣式": ["画中画样式","Camera overlay","カメラの表示設定","카메라 오버레이"],
  "外觀設定會一併錄入影片": ["外观设置将录入视频","This style appears in the video.","この設定は録画に反映されます。","영상에 적용되는 스타일입니다."],
  "隱藏畫面": ["隐藏画面","Hide camera","非表示","숨기기"],
  "形狀": ["形状","Shape","形状","모양"],
  "圓角": ["圆角","Rounded","角丸","둥근 모서리"],
  "圓形": ["圆形","Circle","円形","원형"],
  "方形": ["方形","Square","四角","사각형"],
  "外框": ["边框","Border","枠","테두리"],
  "白色": ["白色","White","白","흰색"],
  "藍色": ["蓝色","Blue","青","파란색"],
  "橘色": ["橙色","Orange","オレンジ","주황색"],
  "無外框": ["无边框","None","なし","없음"],
  "背景效果": ["背景效果","Background","背景効果","배경 효과"],
  "原始背景": ["原始背景","Original","元の背景","원본 배경"],
  "模糊背景": ["模糊背景","Blur","ぼかし","흐리게"],
  "自動去背": ["自动去背景","Remove background","背景を削除","배경 제거"],
  "自訂虛擬背景": ["自定义虚拟背景","Virtual background","仮想背景","가상 배경"],
  "選擇背景圖片（JPG、PNG 或 WebP）": ["选择背景图片（JPG、PNG 或 WebP）","Background image (JPG, PNG or WebP)","背景画像（JPG、PNG、WebP）","배경 이미지 (JPG, PNG 또는 WebP)"],
  "人像清晰優先使用 Windows DirectML，無法啟動時自動改用內建 CPU 模型。辨識持續過慢時會自動暫用快速模型。RVM 或備援模型可能需要連網。特效會增加負載，若畫面不順，請選效能優先或原始背景。": ["人像清晰优先使用 DirectML，失败时改用 CPU。过慢时暂用快速模型。RVM 或备用模型可能需要联网。卡顿时请选择快速模式或原始背景。","Portrait uses DirectML, then CPU if unavailable. Slow detection triggers fast mode. RVM or fallback models may need internet. For lag, use fast mode or the original background.","人物優先は DirectML、利用不可時は CPU を使います。遅い場合は高速処理に切り替えます。RVM や代替モデルは通信が必要な場合があります。遅延時は高速または元の背景を選んでください。","인물 모드는 DirectML을 우선 사용하며 불가능하면 CPU로 전환합니다. 느리면 고속 모드로 전환합니다. RVM과 대체 모델은 인터넷이 필요할 수 있습니다. 지연 시 고속 또는 원본 배경을 선택하세요."],
  "去背品質": ["抠图质量","Segmentation quality","切り抜き品質","배경 제거 품질"],
  "人像清晰（自動 GPU）": ["人像清晰（自动 GPU）","Portrait (auto GPU)","人物優先（自動 GPU）","인물 우선 (자동 GPU)"],
  "人像清晰（CPU）": ["人像清晰（CPU）","Portrait (CPU)","人物優先（CPU）","인물 우선 (CPU)"],
  "效能優先（快速）": ["性能优先（快速）","Fast","速度優先","성능 우선"],
  "RVM＋人像保護（實驗性）": ["RVM＋人像保护（实验性）","RVM + portrait protection (beta)","RVM＋人物保護（試験版）","RVM + 인물 보호 (실험)"],
  "外框粗細": ["边框粗细","Border width","枠の太さ","테두리 두께"],
  "細（1 倍）": ["细（1 倍）","Thin (1×)","細（1倍）","얇게 (1배)"],
  "中（2 倍）": ["中（2 倍）","Medium (2×)","中（2倍）","보통 (2배)"],
  "粗（4 倍）": ["粗（4 倍）","Thick (4×)","太（4倍）","굵게 (4배)"],
  "特粗（6 倍）": ["特粗（6 倍）","Extra thick (6×)","極太（6倍）","매우 굵게 (6배)"],
  "顯示姓名牌": ["显示姓名牌","Show name tag","名札を表示","이름표 표시"],
  "姓名牌文字": ["姓名牌文字","Name tag text","名札の文字","이름표 문구"],
  "姓名牌樣式": ["姓名牌样式","Name tag style","名札のスタイル","이름표 스타일"],
  "橫幅": ["横幅","Banner","バナー","배너"],
  "膠囊": ["胶囊","Pill","カプセル","캡슐"],
  "簡約": ["简约","Minimal","シンプル","심플"],
  "重點色": ["强调色","Accent","アクセント","강조색"],
  "姓名牌尺寸": ["姓名牌尺寸","Name tag size","名札サイズ","이름표 크기"],
  "特大": ["特大","Extra large","特大","매우 크게"],
  "背景顏色": ["背景颜色","Background color","背景色","배경색"],
  "背景透明度：": ["背景透明度：","Transparency: ","背景の透明度：","배경 투명도: "],
  "等待設定": ["等待设置","Ready","待機中","대기 중"],
  "開始擷取與錄製": ["开始捕获与录制","Start recording","録画開始","녹화 시작"],
  "載入本機影片剪輯": ["载入本地视频编辑","Open video to edit","動画を開いて編集","동영상 열기"],
  "暫停": ["暂停","Pause","一時停止","일시 정지"],
  "結束錄影": ["结束录制","Stop recording","録画終了","녹화 종료"],
  "錄製已順利完成！": ["录制完成！","Recording complete!","録画が完了しました！","녹화 완료!"],
  "影片檔已準備就緒；支援的瀏覽器會記住上次儲存位置。": ["视频已准备好。支持的浏览器会记住保存位置。","Video ready. Supported browsers remember the save location.","動画の準備ができました。対応ブラウザーは保存先を記憶します。","영상이 준비되었습니다. 지원 브라우저는 저장 위치를 기억합니다."],
  "重新錄製": ["重新录制","New recording","新規録画","새 녹화"],
  "下載影片檔": ["下载视频","Download video","動画をダウンロード","동영상 다운로드"],
  "基本影片剪輯": ["基本视频编辑","Video editor","動画編集","동영상 편집"],
  "裁切或分割會在瀏覽器本機重新輸出影片": ["裁剪或分割将本地重新输出视频","Trim and split locally","ローカルでトリミング・分割","기기에서 자르기 및 분할"],
  "片長：--": ["时长：--","Duration: --","長さ：--","길이: --"],
  "時間軸播放頭": ["时间轴播放头","Playhead","再生ヘッド","재생 헤드"],
  "拖曳裁切開始位置": ["拖动起点","Drag start","開始点をドラッグ","시작점 드래그"],
  "拖曳裁切結束位置": ["拖动终点","Drag end","終了点をドラッグ","끝점 드래그"],
  "影片音訊波形": ["音频波形","Audio waveform","音声波形","오디오 파형"],
  "正在分析音訊…": ["正在分析音频…","Analyzing audio…","音声解析中…","오디오 분석 중…"],
  "局部音量調整線": ["局部音量线","Volume curve","音量カーブ","볼륨 곡선"],
  "點擊加入音量節點": ["点击添加音量节点","Click to add a volume point","クリックで音量点を追加","클릭하여 볼륨 지점 추가"],
  "整體音量": ["整体音量","Master volume","全体音量","전체 볼륨"],
  "整體還原 100%": ["还原至 100%","Reset to 100%","100% に戻す","100%로 초기화"],
  "重設白線": ["重置白线","Reset curve","白線をリセット","흰색 선 초기화"],
  "試聽原音": ["试听原声","Play original","原音を試聴","원음 듣기"],
  "整體音量調整全片，白線調整局部（0～400%）。兩者相乘，虛線代表白線 100%。": ["整体音量乘以局部音量（0～400%），虚线表示局部 100%。","Master volume multiplies the local curve (0–400%). The dashed line marks 100%.","全体音量に白線の値（0～400%）を掛けます。破線は 100% です。","전체 볼륨에 구간 볼륨(0~400%)을 곱합니다. 점선은 100%입니다."],
  "點擊縮圖可定位；拖曳左右把手裁切。點擊聲波新增音量節點、拖曳調整，右鍵刪除節點。": ["点击缩略图定位，拖动手柄裁剪。点击波形添加节点，拖动调整，右键删除。","Click a thumbnail to seek. Drag handles to trim. Click the waveform to add points, drag to adjust or right-click to delete.","サムネイルで移動し、ハンドルで切り取ります。波形をクリックして点を追加し、ドラッグで調整、右クリックで削除します。","썸네일로 이동하고 손잡이로 자르세요. 파형을 클릭해 지점을 추가하고 드래그로 조절하거나 우클릭으로 삭제하세요."],
  "開始時間（分:秒）": ["开始时间（分:秒）","Start (mm:ss)","開始（分:秒）","시작 (분:초)"],
  "結束時間（分:秒）": ["结束时间（分:秒）","End (mm:ss)","終了（分:秒）","끝 (분:초)"],
  "分割時間（分:秒）": ["分割时间（分:秒）","Split (mm:ss)","分割（分:秒）","분할 (분:초)"],
  "預覽選取區段": ["预览选区","Preview selection","選択範囲を再生","선택 영역 미리 보기"],
  "輸出裁切影片": ["输出裁剪视频","Export trim","切り出し","잘라서 저장"],
  "在播放頭分割": ["在播放头分割","Split at playhead","再生位置で分割","재생 위치에서 분할"],
  "依指定時間分割": ["按时间分割","Split at time","指定時刻で分割","지정 시간에 분할"],
  "輸出音量調整影片": ["输出音量调整视频","Export with volume changes","音量調整して出力","볼륨 조절 후 저장"],
  "轉換完整影片格式": ["转换完整视频格式","Convert entire video","動画全体を変換","전체 영상 변환"],
  "影片輸出方式": ["视频输出方式","Export mode","出力方法","내보내기 방식"],
  "輸出格式": ["输出格式","Export format","出力形式","출력 형식"],
  "沿用原始格式（預設）": ["沿用原始格式（默认）","Original format (default)","元の形式（既定）","원본 형식 (기본)"],
  "剪輯畫質": ["编辑画质","Export quality","編集画質","편집 화질"],
  "自訂位元率": ["自定义码率","Custom bitrate","カスタムビットレート","사용자 지정 비트 전송률"],
  "影片位元率": ["视频码率","Video bitrate","映像ビットレート","비디오 비트 전송률"],
  "畫面預覽區": ["画面预览区","Preview","プレビュー","미리 보기"],
  "點擊左側「開始擷取」以顯示您的螢幕畫面": ["点击左侧开始录制以显示画面","Click Start recording to select a screen.","録画開始を押して画面を選択します。","녹화 시작을 눌러 화면을 선택하세요."],
  "錄影即將開始": ["录制即将开始","Starting soon","まもなく録画開始","곧 녹화 시작"],
  "取消錄影": ["取消录制","Cancel recording","録画をキャンセル","녹화 취소"],
  "攝影機快速擺放位置": ["摄像头快速定位","Camera position","カメラ位置","카메라 위치"],
  "參考": ["参考","Based on","参考","참고"],
  "述文老師改版": ["述文老师改版","Adapted by Shuwen","述文先生による改訂","수정: 述文 선생님"],
  "GitHub 專案與下載": ["GitHub 项目与下载","GitHub and downloads","GitHub とダウンロード","GitHub 및 다운로드"],
  "：提供網頁版與 Windows 進階版。": ["，提供网页版和 Windows 高级版。"," · Web and Windows Advanced"," · Web 版と Windows 上級版"," · 웹 및 Windows 고급 버전"],
  "檢查更新": ["检查更新","Check for updates","更新を確認","업데이트 확인"],
  "開啟版本下載頁": ["打开下载页","Downloads","ダウンロード","다운로드"],
  "網站說明與介面文字採用": ["网站说明和界面文字采用","Documentation and UI text licensed under","説明と UI テキストのライセンス","설명 및 UI 텍스트 라이선스"],
  "創用 CC 姓名標示-非商業性-相同方式分享 4.0 國際（CC BY-NC-SA 4.0）": ["知识共享 署名-非商业性使用-相同方式共享 4.0 国际","CC BY-NC-SA 4.0 International","CC 表示・非営利・継承 4.0 国際","CC 저작자표시-비영리-동일조건변경허락 4.0 국제"],
  "授權。": ["授权。",".","。","."],
  "Retina 原始畫質（長邊上限 4096）": ["Retina 原画质（长边最多 4096）","Retina (long edge ≤ 4096)","Retina（長辺最大 4096）","Retina (긴 변 최대 4096)"],
  "省電（長邊上限 1280）": ["省电（长边最多 1280）","Power saver (long edge ≤ 1280)","省電力（長辺最大 1280）","절전 (긴 변 최대 1280)"],
  "自動（優先硬體）": ["自动（优先硬件）","Auto (hardware first)","自動（ハードウェア優先）","자동 (하드웨어 우선)"],
  "只用硬體編碼": ["仅硬件编码","Hardware only","ハードウェアのみ","하드웨어만"],
  "人像清晰與效能優先使用內建模型。辨識持續過慢時會自動暫用快速模型。RVM 或備援模型可能需要連網。特效會增加負載，若畫面不順，請選效能優先或原始背景。": ["人像和快速模式使用内置模型。过慢时暂用快速模型。RVM 或备用模型可能需要网络。卡顿时请选择快速模式或原始背景。","Portrait and Fast use built-in models. Slow detection switches to Fast. RVM or fallback models may need internet. For lag, choose Fast or Original.","人物優先と高速は内蔵モデルを使用し、遅い時は高速に切り替わります。RVM や代替モデルには通信が必要な場合があります。遅延時は高速または元の背景を選んでください。","인물 및 고속 모드는 내장 모델을 사용하며 느리면 고속으로 전환합니다. RVM 또는 대체 모델은 인터넷이 필요할 수 있습니다. 지연 시 고속 또는 원본을 선택하세요."],
  "人像清晰（預設・內建模型）": ["人像清晰（默认内置）","Portrait (built-in)","人物優先（内蔵）","인물 우선 (내장)"],
  "介面語言": ["界面语言","Language","表示言語","표시 언어"],
  "跟隨系統": ["跟随系统","System default","システムに合わせる","시스템 설정 사용"],
  "系統語言": ["系统语言","System language","システム言語","시스템 언어"],
  "無法儲存語言設定": ["无法保存语言设置","Could not save language","言語設定を保存できません","언어 설정 저장 실패"],
  "螢幕錄影工具 Pro 進階版": ["屏幕录制工具 Pro 高级版","Screen Recorder Pro Advanced","画面録画ツール Pro 上級版","화면 녹화 도구 Pro 고급 버전"],
  "免安裝進階版": ["便携高级版","Advanced Portable","上級ポータブル版","고급 포터블 버전"],
  "進階版": ["高级版","Advanced","上級版","고급 버전"],
  "▧ 自訂錄影範圍（拖曳框選）": ["▧ 自定义范围（拖动框选）","▧ Select region","▧ 範囲指定","▧ 영역 선택"],
  "重新整理麥克風": ["刷新麦克风","Refresh mics","マイクを更新","마이크 새로 고침"],
  "重新整理": ["刷新","Refresh","更新","새로 고침"],
  "測試收音 5 秒": ["测试收音 5 秒","Test mic (5 s)","5 秒テスト","5초 테스트"],
  "麥克風輸入音量": ["麦克风输入音量","Mic level","入力レベル","입력 레벨"],
  "麥克風音量": ["麦克风音量","Mic volume","マイク音量","마이크 볼륨"],
  "預設麥克風": ["默认麦克风","Default mic","既定のマイク","기본 마이크"],
  "測試與錄影時會顯示麥克風音量": ["测试和录制时显示麦克风音量","Mic levels appear during tests and recording","テスト・録画中にマイク音量を表示します","테스트 및 녹화 중 마이크 볼륨 표시"],
  "請說話": ["请说话","Speak now","話してください","말씀하세요"],
  "測試不會儲存音檔": ["测试不会保存音频","Test audio is not saved","テスト音声は保存されません","테스트 소리는 저장되지 않습니다"],
  "未偵測到明顯聲音": ["未检测到声音","No sound detected","音声が検出されません","소리가 감지되지 않음"],
  "收音偏小": ["音量偏低","Low volume","入力が小さいです","입력 소리가 작습니다"],
  "請靠近麥克風": ["请靠近麦克风","Move closer to the mic","マイクに近づいてください","마이크에 가까이 가세요"],
  "音量接近上限": ["接近音量上限","Near clipping","音量が上限に近いです","최대 볼륨에 가까움"],
  "已收到聲音": ["已收到声音","Sound detected","音声を検出","소리 감지됨"],
  "峰值": ["峰值","Peak","ピーク","피크"],
  "已離線": ["已离线","Offline","オフライン","오프라인"],
  "原生核心直接擷取畫面": ["原生引擎直接捕获画面","captures the screen directly","画面を直接取得します","화면 직접 캡처"],
  "停止錄影後可在此播放": ["停止录制后可在此播放","Play back here after recording stops","停止後にここで再生できます","녹화 종료 후 여기에서 재생하세요"],
  "錄影容量": ["录制容量","Recording space","録画容量","녹화 공간"],
  "關閉容量資訊": ["关闭容量信息","Hide storage info","容量を非表示","용량 정보 숨기기"],
  "顯示容量": ["显示容量","Show storage","容量を表示","용량 표시"],
  "已預留音訊暫存與封裝空間": ["已预留音频缓存和封装空间","Includes temporary audio and muxing space","音声と多重化の一時領域を確保済み","오디오 및 다중화 공간 확보됨"],
  "實際時間依畫面、音訊格式及編碼器而異": ["时间因画面、音频格式和编码器而异","Time varies by content, audio and encoder","内容、音声形式、エンコーダーで時間は変わります","내용, 오디오 및 인코더에 따라 시간은 달라집니다"],
  "無法監測磁碟空間": ["无法监测磁盘空间","Storage unavailable","空き容量を確認できません","남은 공간 확인 불가"],
  "空間不足": ["空间不足","Low disk space","容量不足","공간 부족"],
  "正在提前結束並儲存影片": ["正在提前结束并保存视频","Stopping early and saving","録画を終了し保存中","조기 종료 및 저장 중"],
  "可用": ["可用","Free","空き","사용 가능"],
  "估計還可錄": ["预计还可录","Time left","残り約","남은 시간"],
  "分鐘": ["分钟","min","分","분"],
  "小時": ["小时","h","時間","시간"],
  "秒": ["秒","s","秒","초"],
  "不到": ["不到","under ","未満","미만"],
  "即時儲存": ["实时保存","Save directly as","直接保存","바로 저장"],
  "錄影使用指定的位元率": ["录制使用指定码率","Uses your recording bitrate","指定ビットレートで録画","지정 비트 전송률로 녹화"],
  "已錄製": ["已录制","Recorded","録画済み","녹화됨"],
  "尚未指定（每次開始錄影時詢問）": ["未指定（每次录制时询问）","Ask before each recording","録画ごとに確認","녹화할 때마다 묻기"],
  "精準剪輯": ["精确编辑","Precise editing","精密編集","정밀 편집"],
  "重新編碼": ["重新编码","Re-encode","再エンコード","재인코딩"],
  "保留原畫質": ["保留原画质","Keep original quality","元の画質を維持","원본 화질 유지"],
  "快速輸出": ["快速输出","Quick export","高速出力","빠른 내보내기"],
  "僅調音量": ["仅调整音量","Audio only","音量のみ","볼륨만"],
  "完整影片": ["完整视频","Full video","動画全体","전체 영상"],
  "保留影像": ["保留画面","Copy video","映像を維持","영상 유지"],
  "裁切、分割與音量調整在本機重新輸出影片": ["裁剪、分割和音量调整均在本地输出","Trim, split and adjust volume locally","ローカルでトリミング、分割、音量調整","기기에서 자르기, 분할 및 볼륨 조절"],
  "剪輯後另存新檔": ["编辑后另存为新文件","Edits are saved separately","編集結果は別に保存します","편집본은 별도 저장"],
  "原始影片會保留": ["原视频将保留","Original kept","元の動画は残ります","원본 유지"],
  "全域快捷鍵已啟用": ["全局快捷键已开启","Global shortcuts enabled","グローバルキー有効","전역 단축키 활성화"],
  "切換到其他程式仍可操作": ["切换到其他应用仍可使用","Works in other apps","他のアプリでも使用可能","다른 앱에서도 사용 가능"],
  "無法註冊全域快捷鍵": ["无法注册全局快捷键","Shortcut unavailable","キー登録失敗","단축키 등록 실패"],
  "可能被其他程式占用": ["可能被其他应用占用","May already be in use","使用中の可能性があります","이미 사용 중일 수 있음"],
  "請更換按鍵": ["请更换按键","Choose another shortcut","別のキーを選択","다른 키를 선택하세요"],
  "顯示畫面": ["显示画面","Show camera","表示","표시"],
  "正在準備特效": ["正在准备特效","Loading effect","効果を準備中","효과 준비 중"],
  "開啟攝影機可預覽效果": ["开启摄像头预览效果","Enable camera to preview effects","カメラをオンにして効果を確認","카메라를 켜서 효과 확인"],
  "錄影中": ["录制中","Recording","録画中","녹화 중"],
  "準備錄影": ["准备录制","Preparing","録画準備中","녹화 준비 중"],
  "已暫停": ["已暂停","Paused","一時停止中","일시 정지됨"],
  "繼續": ["继续","Resume","再開","재개"],
  "錄製完成": ["录制完成","Recorded","録画完了","녹화 완료"],
  "選擇錄影畫面": ["选择录制画面","Choose what to record","録画対象を選択","녹화 대상 선택"],
  "請選擇要錄製的螢幕": ["请选择录制屏幕","Choose a screen","画面を選択","화면을 선택하세요"],
  "請選擇要錄製的應用程式視窗": ["请选择录制窗口","Choose an application window","ウィンドウを選択","앱 창을 선택하세요"],
  "重新整理預覽": ["刷新预览","Refresh previews","プレビュー更新","미리 보기 새로 고침"],
  "取消": ["取消","Cancel","キャンセル","취소"],
  "暫時無法預覽": ["暂时无法预览","Preview unavailable","表示できません","미리 보기 불가"],
  "正在取得預覽": ["正在获取预览","Loading previews","取得中","불러오는 중"],
  "無法讀取預覽": ["无法读取预览","Preview failed","取得失敗","미리 보기 실패"],
  "系統選擇器": ["系统选择器","System picker","システムで選択","시스템 선택기"],
  "開啟螢幕錄製權限": ["打开屏幕录制权限","Open screen recording permissions","画面収録の権限を開く","화면 녹화 권한 열기"],
  "拖曳選擇錄影範圍": ["拖动选择录制范围","Drag to select a region","ドラッグして範囲を選択","드래그하여 영역 선택"],
  "尚未選取範圍": ["未选取范围","No selection","未選択","선택 안 됨"],
  "使用此範圍": ["使用此范围","Use selection","この範囲を使用","선택 영역 사용"],
  "像素": ["像素","px","ピクセル","픽셀"],
  "請框選至少": ["请至少选择","Minimum","最小","최소"],
  "請在螢幕快照上拖曳框選。尺寸以螢幕原始像素顯示，輸出時依解析度設定等比例縮小。": ["在截图上拖动框选。尺寸为原始像素，输出时按比例缩小。","Drag on the screenshot. Dimensions are in source pixels. Output scales to your resolution.","画面上でドラッグします。元のピクセルで表示し、出力時は設定に合わせて縮小します。","화면을 드래그하세요. 원본 픽셀로 표시하고 출력 해상도에 맞춰 축소합니다."],
  "目前影片已經儲存完成": ["当前视频已保存","Video saved","動画を保存しました","영상이 저장됨"],
  "是否開始新的錄影": ["是否开始新的录制","Start a new recording","新しい録画を開始しますか","새 녹화를 시작할까요"],
  "要移除所有局部音量節點並將白線重設為 100% 嗎？整體音量會保留。": ["删除所有音量节点并将白线重置为 100%？整体音量将保留。","Remove all volume points and reset the curve to 100%? Master volume stays unchanged.","音量点を削除して白線を 100% に戻しますか？全体音量は維持します。","볼륨 지점을 삭제하고 흰색 선을 100%로 초기화할까요? 전체 볼륨은 유지됩니다."],
  "儲存處理後的影片": ["保存处理后的视频","Save processed video","処理後の動画を保存","처리한 영상 저장"],
  "選擇預設錄影影片儲存位置": ["选择默认保存位置","Choose recording folder","録画の保存先を選択","녹화 폴더 선택"],
  "選擇錄影檔儲存位置": ["选择录制保存位置","Save recording","録画を保存","녹화 저장"],
  "影片": ["视频","Video","動画","동영상"],
  "選擇 Windows 錄音裝置": ["选择 Windows 录音设备","Windows input device","Windows 入力デバイス","Windows 입력 장치"],
  "麥克風": ["麦克风","Microphone","マイク","마이크"],
  "攝影機": ["摄像头","Camera","カメラ","카메라"],
  "儲存上次錄影設定": ["保留录制设置","Remember settings","録画設定を記憶","녹화 설정 기억"],
  "重設為預設值": ["恢复默认","Reset defaults","初期値に戻す","기본값 복원"],
  "將保留目前設定供下次使用。": ["已保留当前设置。","Settings will be remembered.","次回もこの設定を使用します。","다음에도 이 설정을 사용합니다."],
  "下次開啟將使用預設錄影設定；指定儲存資料夾仍保留。": ["下次使用默认设置，保留保存文件夹。","Next time, use defaults and keep the save folder.","次回は保存先を維持して既定値を使用します。","다음에는 저장 폴더를 유지하고 기본 설정을 사용합니다."],
  "已還原預設錄影設定。": ["已恢复默认设置。","Defaults restored.","初期値に戻しました。","기본값 복원 완료."],
  "請先停止錄影，再重設設定。": ["请先停止录制。","Stop recording before resetting.","録画を停止してからリセットしてください。","녹화를 중지한 후 초기화하세요."],
  "以": ["按","At","設定","기준"],
  "估算": ["估算","estimated","推定","예상"],
  "約": ["约","about","約","약"],
  "自動模式使用 CPU 編碼時，檔案大小會隨畫面變化。": ["自动模式使用 CPU 编码时大小因画面而异。","With automatic CPU encoding, size varies by content.","自動 CPU 処理時は内容によって容量が変わります。","자동 CPU 인코딩 시 내용에 따라 크기가 달라집니다."],
  "自動模式使用": ["自动模式使用","Auto mode with","自動モード","자동 모드"],
  "編碼時": ["编码时","encoding","エンコード時","인코딩 시"],
  "檔案大小會隨畫面變化": ["文件大小因画面而异","Size varies by content","内容で容量が変わります","내용에 따라 크기가 달라집니다"],
  "實際大小依畫面變化而定": ["实际大小因画面而异","Size varies by content","容量は内容により変動","내용에 따라 크기가 달라집니다"],
  "實際大小依畫面與編碼器而異": ["实际大小因画面和编码器而异","Size varies by content and encoder","容量は内容とエンコーダーにより変動","내용과 인코더에 따라 크기가 다릅니다"],
  "自動": ["自动","Auto","自動","자동"],
  "自動選擇": ["自动选择","Automatic","自動選択","자동 선택"],
  "小檔案": ["小文件","Compact","小容量","작은 파일"],
  "⚠️ 請改用電腦版 Chrome 或 Edge": ["⚠️ 请使用桌面版 Chrome 或 Edge","⚠️ Use Chrome or Edge on desktop","⚠️ PC 版 Chrome または Edge をお使いください","⚠️ 데스크톱 Chrome 또는 Edge를 사용하세요"],
  "影片已直接儲存到硬碟，可在下方播放。": ["视频已存到硬盘，可在下方播放。","Saved to disk. Play below.","保存しました。下で再生できます。","저장되었습니다. 아래에서 재생하세요."],
  "整體": ["整体","Master","全体","전체"],
  "白線": ["白线","Curve","白線","곡선"],
  "設定": ["设置","Result","設定","설정"],
  "音量": ["音量","Volume","音量","볼륨"],
  "精準剪輯會重新編碼": ["精确编辑会重新编码","Precise editing re-encodes video","精密編集では再エンコードします","정밀 편집은 재인코딩합니다"],
  "並套用音量設定": ["并应用音量设置","Volume changes apply","音量変更を適用します","볼륨 변경 적용"],
  "剪輯畫質不影響錄影": ["编辑画质不影响录制","Export quality does not affect recording","編集画質は録画に影響しません","편집 화질은 녹화에 영향을 주지 않습니다"],
  "會處理完整影片": ["处理完整视频","processes the entire video","動画全体を処理します","전체 영상을 처리합니다"],
  "忽略裁切範圍": ["忽略裁剪范围","Trim ignored","範囲は無視されます","자르기 무시"],
  "影像不重新編碼": ["视频不重新编码","No video re-encoding","映像は再圧縮しません","영상 재인코딩 없음"],
  "讀取片長後顯示容量預估。": ["读取时长后显示预计大小。","Estimated size appears after duration loads.","長さの取得後に推定サイズを表示します。","길이를 읽은 후 예상 크기를 표시합니다."],
  "影片處理準備中": ["正在准备处理视频","Preparing video","処理準備中","영상 준비 중"],
  "取消處理": ["取消处理","Cancel processing","処理を中止","처리 취소"],
  "檢查 Mac 更新": ["检查 Mac 更新","Check for Mac updates","Mac 更新を確認","Mac 업데이트 확인"],
  "隱私與使用說明：": ["隐私与使用说明","Privacy and usage","プライバシーと利用上の注意","개인정보 및 사용 안내"],
  "本軟體為 Windows 免安裝錄影工具。螢幕擷取、攝影機合成與音訊混合均在您的電腦上處理；錄影資料持續寫入您選擇的本機資料夾，依版本與設定儲存影片。錄影長度仍受可用磁碟空間與電腦效能影響。": ["Windows 便携版在本机处理画面、摄像头和音频。视频连续写入所选文件夹，格式取决于版本和设置。时长受磁盘空间和性能限制。","Windows Portable processes screen, camera and audio locally. Video is written continuously to your chosen folder according to edition and settings. Disk space and performance limit duration.","Windows ポータブル版では画面、カメラ、音声を端末内で処理し、版と設定に従って指定先に順次保存します。録画時間は空き容量と性能に依存します。","Windows 포터블 버전은 화면, 카메라, 오디오를 기기에서 처리합니다. 버전과 설정에 따라 선택한 폴더에 계속 저장됩니다. 녹화 시간은 공간과 성능에 따라 달라집니다."],
  "進階版原生錄製 MP4／MKV，剪輯後可另存 WebM。": ["高级版原生录制 MP4/MKV，可编辑导出 WebM。","Advanced records MP4/MKV natively and exports WebM in the editor.","上級版は MP4/MKV で録画し、編集後に WebM で保存できます。","고급 버전은 MP4/MKV로 녹화하고 편집 후 WebM으로 저장합니다."],
  "本軟體不會將錄影畫面或音訊上傳至伺服器。檢查更新會連線至 GitHub；部分選用功能可能需要下載外部資源。錄製內容的使用授權與相關責任，請由使用者自行確認。": ["不会上传录制画面或音频。检查更新会连接 GitHub，部分功能需要下载资源。请自行确认录制内容的授权和责任。","Recordings and audio are not uploaded. Update checks contact GitHub. Optional features may download resources. You are responsible for permissions and use of recorded material.","映像と音声はアップロードしません。更新確認時は GitHub に接続します。一部機能ではリソースを取得します。録画内容の利用許諾と責任はご自身でご確認ください。","영상과 소리는 업로드하지 않습니다. 업데이트 확인 시 GitHub에 연결하며 일부 기능은 자료를 다운로드합니다. 녹화물의 사용 권한과 책임은 사용자가 확인하세요."],
  "Rust 原生核心": ["Rust 原生引擎","Native Rust engine","Rust ネイティブエンジン","Rust 네이티브 엔진"],
  "首次錄影請在「系統設定 → 隱私權與安全性」允許螢幕與系統音訊錄製，並依需要允許麥克風、相機。變更權限後請按 ⌘Q 結束再重開。": ["请在「系统设置 → 隐私与安全性」允许屏幕和系统音频录制，按需允许麦克风和相机。更改后按 ⌘Q 退出并重新打开。","In System Settings → Privacy & Security, allow Screen & System Audio Recording. Allow Microphone and Camera as needed. Quit with ⌘Q and reopen after changing permissions.","「システム設定 → プライバシーとセキュリティ」で画面とシステムオーディオの収録、必要に応じてマイクとカメラを許可します。変更後は ⌘Q で終了して開き直してください。","시스템 설정 → 개인정보 보호 및 보안에서 화면 및 시스템 오디오 녹음을 허용하세요. 필요하면 마이크와 카메라도 허용하세요. 변경 후 ⌘Q로 종료하고 다시 여세요."],
  "Mac 原生核心使用 VideoToolbox 自動選擇編碼器。錄製時編碼，停止後封裝 MP4／MKV。每個音源每小時暫存約 0.7 GB，請預留影片副本空間。可使用攝影機、姓名牌及背景特效。錄影前請先調整子母畫面位置與大小。支援框選、浮水印及姓名牌。WebM 可在剪輯區匯出。": ["Mac 使用 VideoToolbox 自动选择编码器，录制时编码，停止后封装 MP4/MKV。每路音频每小时约需 0.7 GB 临时空间，另需视频副本空间。支持摄像头、背景特效、选区、水印和姓名牌。录制前调整画中画位置和大小。可在编辑区导出 WebM。","VideoToolbox selects the encoder. Mac encodes live and packages MP4/MKV on stop. Reserve 0.7 GB per audio source per hour plus space for a video copy. Set camera size and position before recording. Supports effects, regions, watermarks and name tags. Export WebM in the editor.","VideoToolbox がエンコーダーを選び、録画後に MP4/MKV にまとめます。音源ごとに毎時約 0.7 GB と動画コピー用の容量が必要です。カメラの位置とサイズは録画前に設定してください。背景効果、範囲指定、透かし、名札に対応。編集画面で WebM に出力できます。","VideoToolbox에서 인코더를 선택하며 실시간 인코딩 후 MP4/MKV로 저장합니다. 음원당 시간당 0.7 GB와 영상 복사 공간이 필요합니다. 녹화 전에 카메라 위치와 크기를 조정하세요. 배경 효과, 영역, 워터마크, 이름표를 지원합니다. 편집기에서 WebM으로 내보낼 수 있습니다."],
  "錄製中編碼": ["录制时编码","Live encoding","録画中にエンコード","실시간 인코딩"],
  "停止後封裝為": ["停止后封装为","On stop, save as","停止後の形式","중지 시 저장 형식"],
  "擷取編碼與品質": ["捕获编码与质量","Capture quality","取得品質","캡처 품질"],
  "螢幕錄影工具": ["屏幕录制工具","Screen Recorder","画面録画ツール","화면 녹화 도구"],
  "小黃老師嘿技術 2026 螢幕錄影工具 Pro": ["小黄老师嘿技术 2026 屏幕录制工具 Pro","Teacher Huang’s 2026 Screen Recorder Pro","小黄先生の 2026 画面録画ツール Pro","황 선생님의 2026 화면 녹화 도구 Pro"],
  "本軟體為 macOS錄影工具。螢幕擷取、攝影機合成與音訊混合均在您的電腦上處理；錄影資料持續寫入您選擇的本機資料夾，依版本與設定儲存影片。錄影長度仍受可用磁碟空間與電腦效能影響。": ["macOS在本机处理画面、摄像头和音频。视频连续写入所选文件夹，格式取决于版本和设置。时长受磁盘空间和性能限制。","macOS processes screen, camera and audio locally. Video is written continuously to your chosen folder according to edition and settings. Disk space and performance limit duration.","macOSでは画面、カメラ、音声を端末内で処理し、版と設定に従って指定先に順次保存します。録画時間は空き容量と性能に依存します。","macOS은 화면, 카메라, 오디오를 기기에서 처리합니다. 버전과 설정에 따라 선택한 폴더에 계속 저장됩니다. 녹화 시간은 공간과 성능에 따라 달라집니다."],
  "Mac 進階版使用 Rust 原生錄製 MP4／MKV，剪輯可另存 WebM。": ["Mac · Rust · 高级版原生录制 MP4/MKV，可编辑导出 WebM。","Mac · Rust · Advanced records MP4/MKV natively and exports WebM in the editor.","Mac · Rust · 上級版は MP4/MKV で録画し、編集後に WebM で保存できます。","Mac · Rust · 고급 버전은 MP4/MKV로 녹화하고 편집 후 WebM으로 저장합니다."],
  "請重新整理": ["请刷新","Refresh to retry","更新してください","새로 고침하세요"],
  "找不到可錄製的畫面，請確認視窗已開啟。": ["未找到可录制画面，请确认窗口已打开。","No sources found. Make sure a window is open.","対象がありません。ウィンドウを開いてください。","녹화 대상이 없습니다. 창을 열어 주세요."],
  "讀取逾時": ["读取超时","Timed out","タイムアウト","시간 초과"],
  "選擇畫面失敗": ["选择画面失败","Selection failed","選択失敗","선택 실패"],
  "請在「系統設定 → 隱私權與安全性 → 螢幕與系統音訊錄製」允許目前使用的進階版，再按 ⌘Q 完全結束並重新開啟。": ["请在系统设置 → 隐私与安全性 → 屏幕与系统音频录制中允许本应用，再按 ⌘Q 退出并重开。","Allow this app in System Settings → Privacy & Security → Screen & System Audio Recording. Quit with ⌘Q and reopen.","システム設定 → プライバシーとセキュリティ → 画面とシステムオーディオの収録でこのアプリを許可し、⌘Q で終了して開き直してください。","시스템 설정 → 개인정보 보호 및 보안 → 화면 및 시스템 오디오 녹음에서 이 앱을 허용하고 ⌘Q로 종료한 후 다시 여세요."],
  "請手動開啟系統設定，確認權限後再試。": ["请手动打开系统设置，确认权限后重试。","Open System Settings, check permissions and retry.","システム設定で権限を確認し、再試行してください。","시스템 설정에서 권한을 확인하고 다시 시도하세요."],
  "在螢幕預覽上拖曳框選，確認後只錄製選取區域。": ["拖动框选，仅录制所选区域。","Drag to select the area to record.","ドラッグして録画範囲を選択します。","드래그하여 녹화 영역을 선택하세요."],
  "已選取畫面寬度的": ["已选宽度","Width","幅","너비"],
  "高度的": ["高度","Height","高さ","높이"],
  "請放大範圍": ["请扩大范围","Select a larger area","範囲を広げてください","영역을 넓히세요"],
  "請稍候": ["请稍候","Please wait","お待ちください","잠시 기다려 주세요"],
  "麥克風測試尚未完成": ["麦克风测试尚未完成","Mic test still running","マイクテスト中","마이크 테스트 중"],
  "請等候麥克風測試完成": ["请等待麦克风测试完成","Wait for the mic test","マイクテスト終了までお待ちください","마이크 테스트가 끝날 때까지 기다리세요"],
  "請確認輸入裝置及靜音設定": ["请确认输入设备及静音设置","Check input and mute settings","入力機器とミュートを確認","입력 장치 및 음소거 확인"],
  "請檢查裝置及靜音設定": ["请检查设备和静音设置","Check device and mute settings","機器とミュートを確認","장치 및 음소거 확인"],
  "請降低麥克風音量": ["请降低麦克风音量","Reduce mic volume","マイク音量を下げてください","마이크 볼륨을 줄이세요"],
  "請降低輸入音量": ["请降低输入音量","Reduce input volume","入力音量を下げてください","입력 볼륨을 줄이세요"],
  "請重新選擇麥克風": ["请重新选择麦克风","Reselect your mic","マイクを再選択してください","마이크를 다시 선택하세요"],
  "上次使用的裝置已離線": ["上次使用的设备已离线","Previous device offline","前回の機器はオフラインです","이전 장치 오프라인"],
  "無法讀取裝置": ["无法读取设备","Device unavailable","機器を取得できません","장치 사용 불가"],
  "請檢查麥克風後重新整理": ["请检查麦克风后刷新","Check mic and refresh","マイクを確認して更新","마이크 확인 후 새로 고침"],
  "請輸入": ["请输入","Enter","入力","입력"],
  "之間的整數": ["之间的整数","as an integer","の範囲の整数","범위의 정수"],
  "位元率請輸入": ["码率请输入","Enter a bitrate of","ビットレートを入力","비트 전송률 입력"],
  "的整數": ["的整数","as an integer","の整数","정수"],
  "請先選擇浮水印": ["请先选择水印","Choose a watermark","透かしを選択","워터마크 선택"],
  "圖片": ["图片","image","画像","이미지"],
  "請輸入浮水印文字": ["请输入水印文字","Enter watermark text","透かし文字を入力","워터마크 문구 입력"],
  "請先選擇背景圖片": ["请先选择背景图片","Choose a background image","背景画像を選択","배경 이미지 선택"],
  "請先開啟攝影機並確認預覽": ["请开启摄像头并确认预览","Enable the camera and check the preview","カメラをオンにしてプレビューを確認","카메라를 켜고 미리 보기 확인"],
  "無法存取攝影機": ["无法访问摄像头","Camera inaccessible","カメラにアクセスできません","카메라 접근 불가"],
  "攝影機沒有啟動": ["摄像头未启动","Camera is off","カメラがオフです","카메라 꺼짐"],
  "請檢查裝置": ["请检查设备","Check device","機器を確認","장치 확인"],
  "原始影像直錄": ["原始画面直录","Direct capture","直接録画","직접 녹화"],
  "硬體編碼": ["硬件编码","Hardware encoding","ハードウェア処理","하드웨어 인코딩"],
  "框選": ["框选","Region","範囲","영역"],
  "目標": ["目标","Target","目標","목표"],
  "正在完成影片儲存": ["正在保存视频","Saving video","動画保存中","영상 저장 중"],
  "錄影已儲存": ["录制已保存","Recording saved","録画保存済み","녹화 저장됨"],
  "正在轉檔": ["正在转换","Converting","変換中","변환 중"],
  "在資料夾中顯示": ["在文件夹中显示","Show in folder","フォルダーで表示","폴더에서 보기"],
  "磁碟空間不足": ["磁盘空间不足","Disk space low","空き容量不足","디스크 공간 부족"],
  "已提前結束錄影": ["已提前结束录制","Recording stopped early","録画を早期終了しました","녹화 조기 종료"],
  "已儲存": ["已保存","Saved","保存済み","저장됨"],
  "影片已儲存": ["视频已保存","Video saved","動画を保存しました","영상 저장됨"],
  "啟動錄影失敗": ["启动录制失败","Failed to start recording","録画開始失敗","녹화 시작 실패"],
  "無法開始錄影": ["无法开始录制","Cannot start recording","録画できません","녹화 시작 불가"],
  "無法取得系統音訊": ["无法获取系统音频","System audio unavailable","システム音声を取得できません","시스템 오디오 사용 불가"],
  "請允許系統音訊錄製並重新啟動程式": ["请允许录制系统音频并重启应用","Allow system audio recording and restart the app","システム音声の収録を許可して再起動してください","시스템 소리 녹음을 허용하고 앱을 다시 시작하세요"],
  "或關閉系統音訊後再錄影": ["或关闭系统音频后录制","Or turn off system audio","またはシステム音声をオフにしてください","또는 시스템 소리를 끄세요"],
  "影片已載入": ["视频已载入","Video loaded","動画読み込み済み","영상 불러옴"],
  "正在讀取影片資訊": ["正在读取视频信息","Reading video","動画読み込み中","영상 불러오는 중"],
  "片長": ["时长","Duration","長さ","길이"],
  "時間軸已準備完成，可以點擊或拖曳編輯。": ["时间轴已准备好，点击或拖动编辑。","Timeline ready. Click or drag to edit.","タイムラインの準備ができました。クリックまたはドラッグして編集できます。","타임라인 준비 완료. 클릭하거나 드래그하여 편집하세요."],
  "保留原編碼": ["保留原编码","Keep source codec","元のコーデックを保持","원본 코덱 유지"],
  "輸出": ["输出","Export","出力","내보내기"],
  "裁切起點可能提前": ["裁剪起点可能提前","Trim may start earlier","開始位置が早まる場合があります","시작점이 앞당겨질 수 있습니다"],
  "分割會移至指定時間之後的第一個關鍵影格": ["分割移至下一关键帧","Splits use the next keyframe","次のキーフレームで分割します","다음 키프레임에서 분할됩니다"],
  "若要精準切點或同時調音量": ["如需精确切点或调整音量","For exact cuts or volume changes","正確なカットや音量変更には","정확한 자르기나 볼륨 조절 시"],
  "請選精準剪輯": ["请选择精确编辑","Choose precise editing","精密編集を選択","정밀 편집 선택"],
  "全片約": ["全片约","Full video ≈","全体約","전체 약"],
  "裁切約": ["裁剪约","Trim ≈","切り出し約","자르기 약"],
  "分割約": ["分割约","Split ≈","分割約","분할 약"],
  "依來源平均位元率估算": ["按原平均码率估算","Estimated from source bitrate","元の平均ビットレートで推定","원본 평균 비트 전송률 기준"],
  "含": ["含","Includes","含む","포함"],
  "音訊": ["音频","Audio","音声","오디오"],
  "實際依內容而異": ["实际依内容而异","Varies by content","内容によって異なります","내용에 따라 다름"],
  "預設畫質會依影片內容調整位元率。選擇「自訂位元率」可預估輸出容量。": ["默认画质根据内容调整码率。选择自定义码率查看预计大小。","Default quality adapts to content. Choose custom bitrate for a size estimate.","既定画質は内容に応じて変わります。容量の推定にはビットレートを指定してください。","기본 화질은 내용에 따라 바뀝니다. 예상 크기는 사용자 지정 비트 전송률을 선택하세요."],
  "正在預覽": ["正在预览","Previewing","プレビュー中","미리 보는 중"],
  "正在輸出裁切影片": ["正在输出裁剪视频","Exporting trim","切り出し中","자른 영상 내보내는 중"],
  "正在輸出兩段影片": ["正在输出两段视频","Exporting both clips","2 本の動画を出力中","두 영상 내보내는 중"],
  "正在轉換完整影片": ["正在转换完整视频","Converting video","動画変換中","영상 변환 중"],
  "正在轉換完整影片並套用音量": ["正在转换视频并调整音量","Converting with volume changes","音量を変更して変換中","볼륨 조절 및 변환 중"],
  "完整影片轉檔完成": ["完整视频转换完成","Conversion complete","変換完了","변환 완료"],
  "原始影片仍保留": ["保留原视频","Original preserved","元動画を維持","원본 유지"],
  "編輯區仍保留原始影片": ["编辑区保留原视频","Original remains in editor","元の動画は編集画面に残ります","편집기에 원본 유지"],
  "影片處理中": ["视频处理中","Processing video","動画処理中","영상 처리 중"],
  "已處理": ["已处理","Processed","処理済み","처리됨"],
  "正在讀取成品音軌，比對音量…": ["正在比对音量…","Comparing audio levels…","音量を比較中…","볼륨 비교 중…"],
  "正在調整完整影片的音訊": ["正在调整视频音频","Adjusting audio","音声調整中","오디오 조절 중"],
  "保留原影像": ["保留原画面","Video preserved","映像を維持","원본 영상 유지"],
  "已調整完整影片音量，保留原影像並另存新檔。": ["音量已调整，保留原画面另存新文件。","Volume adjusted in a new file. Video preserved.","映像を維持し音量調整後に別名保存しました。","원본 영상을 유지하고 볼륨을 조절하여 별도 저장했습니다."],
  "裁切與音量調整完成": ["裁剪和音量调整完成","Trim and volume changes complete","切り出しと音量調整が完了","자르기 및 볼륨 조절 완료"],
  "無損裁切完成": ["无损裁剪完成","Lossless trim complete","無劣化カット完了","무손실 자르기 완료"],
  "未調整音量": ["未调整音量","Volume unchanged","音量変更なし","볼륨 변경 없음"],
  "已依關鍵影格分割，兩段影片保留原畫質並儲存於同一資料夾。": ["已按关键帧分割，两段视频以原画质保存在同一文件夹。","Split on a keyframe. Both clips keep original quality and share a folder.","キーフレームで分割し、元の画質のまま同じフォルダーに保存しました。","키프레임에서 분할하여 두 영상을 원본 화질로 같은 폴더에 저장했습니다."],
  "分割與音量調整完成，兩段影片已分別儲存。": ["已分割并调整音量，分别保存两段视频。","Split and volume changes complete. Both clips saved.","分割と音量調整が完了し、2 本を保存しました。","분할 및 볼륨 조절 후 두 영상을 저장했습니다."],
  "正在檢查新版本": ["正在检查新版本","Checking for updates","更新を確認中","업데이트 확인 중"],
  "目前": ["当前","Current","現在","현재"],
  "已是最新可用版本": ["已是最新版本","Up to date","最新版です","최신 버전입니다"],
  "發現新版本": ["发现新版本","Update available","更新があります","업데이트 있음"],
  "可前往下載頁更新": ["可前往下载页更新","Visit downloads to update","ダウンロードから更新できます","다운로드에서 업데이트하세요"],
  "檢查更新失敗": ["检查更新失败","Update check failed","更新確認失敗","업데이트 확인 실패"],
  "請確認網路後重試": ["请检查网络后重试","Check connection and retry","接続を確認して再試行","네트워크 확인 후 다시 시도"],
  "攝影機移到左下": ["左下","Bottom left","左下","왼쪽 아래"],
  "下方置中": ["底部居中","Bottom center","下中央","아래쪽 가운데"],
  "攝影機移到下方置中": ["底部居中","Bottom center","下中央","아래쪽 가운데"],
  "攝影機移到右下": ["右下","Bottom right","右下","오른쪽 아래"],
  "左側置中": ["左侧居中","Middle left","左中央","왼쪽 가운데"],
  "攝影機移到左側置中": ["左侧居中","Middle left","左中央","왼쪽 가운데"],
  "右側置中": ["右侧居中","Middle right","右中央","오른쪽 가운데"],
  "攝影機移到右側置中": ["右侧居中","Middle right","右中央","오른쪽 가운데"],
  "畫面中央": ["正中","Center","中央","가운데"],
  "攝影機移到畫面中央": ["正中","Center","中央","가운데"]
};
const languages = {'zh-TW':'繁體中文','en':'English','zh-CN':'简体中文','ja':'日本語','ko':'한국어'};
function detect(tag) {
  try {
    const locale = new Intl.Locale(tag.replaceAll('_','-'));
    if (locale.language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-TW' : 'zh-CN';
    return ['ja','ko'].includes(locale.language) ? locale.language : 'en';
  } catch { return 'en'; }
}
function translate(source, lang) {
  const column = ['zh-CN','en','ja','ko'].indexOf(lang);
  if (column < 0 || !/[\u3400-\u9fff]/.test(source)) return source;
  const lookup = key => Object.hasOwn(messages,key) ? messages[key][column] : undefined;
  const exact = lookup(source.trim());
  if (exact != null) return source.replace(source.trim(),()=>exact);
  // Preserve file paths, numbers, technical names and unrecognized diagnostics.
  const pathAt = source.search(/(?:[a-z]:[\\/]|\/Users\/|\/Volumes\/|\\\\)/i);
  if (pathAt >= 0) {
    const end = source.indexOf('\n',pathAt);
    return translate(source.slice(0,pathAt),lang) + (end<0 ? source.slice(pathAt) :
      source.slice(pathAt,end) + translate(source.slice(end),lang));
  }
  return source.replace(/[\u3400-\u9fff]+/g, key => lookup(key) ?? key)
    .replace(/[，。；：？（）]/g, mark => lang==='en'||lang==='ko' ? [', ','. ','. ',': ','?',' (',')']['，。；：？（）'.indexOf(mark)] : mark);
}
if (typeof module !== 'undefined' && module.exports) module.exports = {detect, languages, translate};
else if (window.desktopRecorderBridge?.edition === 'advanced' && window.desktopRecorderBridge.language) {
  const bridge = window.desktopRecorderBridge;
  const system = detect(bridge.language.system);
  let preference = Object.hasOwn(languages,bridge.language.preference) ? bridge.language.preference : 'auto';
  let lang;
  const t = value => typeof value==='string' ? translate(value,lang) : value;
  const header = document.querySelector('header');
  const picker = document.createElement('div');
  picker.id='languagePicker';
  picker.innerHTML = `<button type="button" aria-expanded="false" aria-controls="languagePanel">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg>
    <span></span>⌄</button><div id="languagePanel" hidden><strong></strong><div></div></div>`;
  const style=document.createElement('style');
  style.textContent=`
    html.desktop-mode header {position:relative;z-index:40;gap:12px;padding:12px 24px}
    header > div:nth-child(2){margin-left:auto}
    #languagePicker {position:relative;flex:none;font-size:14px}
    #languagePicker button{display:flex;align-items:center;gap:9px;padding:8px 12px;border-radius:9px;cursor:pointer;color:#1e3a8a}
    #languagePicker > button{border:1px solid #c7d7fe;background:#f2f6ff}
    #languagePanel {position:absolute;right:0;top:calc(100% + 6px);width:288px;padding:14px;background:white;border:1px solid #dbeafe;border-radius:14px;box-shadow:0 14px 44px #0f172a30}
    #languagePanel strong{display:block;padding:4px 12px 10px}
    #languagePanel button{width:100%;text-align:left;display:block}
    #languagePanel small{display:block;color:#475569}
    #languagePanel button:hover,#languagePanel [aria-pressed=true]{background:#eaf2ff}
    #languagePanel [aria-pressed=true]::before{content:'✓';float:right}
    html.desktop-mode main select{max-width:100%;min-width:0;text-overflow:ellipsis}
    html.desktop-mode main button{overflow-wrap:anywhere}
    html.desktop-mode main section:first-child label{min-width:0}
    @media(max-width:1200px){html.desktop-mode main{padding:14px;gap:16px;grid-template-columns:minmax(350px,1fr) minmax(0,2fr)}}
  `;
  document.head.append(style);
  header.append(picker);
  const trigger=picker.firstElementChild, panel=picker.lastElementChild;
  function close(){panel.hidden=true;trigger.setAttribute('aria-expanded','false')}
  trigger.onclick=()=>{
    if(!panel.hidden)return close();
    panel.hidden=false;trigger.setAttribute('aria-expanded','true');
    panel.querySelector('[aria-pressed=true]').focus();
  };
  document.addEventListener('click',e=>{if(!picker.contains(e.target))close()});
  picker.addEventListener('keydown',e=>{if(e.key==='Escape'){close();trigger.focus()}});
  picker.addEventListener('focusout',e=>{if(e.relatedTarget&&!picker.contains(e.relatedTarget))close()});
  const originals=new WeakMap();
  const excluded='script,style,svg,canvas,textarea,[contenteditable],#languagePicker,#webcamNameplate,#watermarkPreview,[data-verbatim]';
  const attributes=['title','aria-label','placeholder'];
  function change(node,key,value,set){
    if(!value || (node.parentElement?.id==='desktopFolderPath' && !value.startsWith('尚未指定') && !originals.has(node)))return;
    if(!originals.has(node)&&!/[\u3400-\u9fff]/.test(value))return;
    const records=originals.get(node)||{};
    const previous=records[key];
    const source=previous?.rendered===value ? previous.source : value;
    if(!/[\u3400-\u9fff]/.test(source))return;
    const rendered=t(source);
    records[key]={source,rendered};
    originals.set(node,records);
    if(rendered!==value)set(rendered);
  }
  function visit(node){
    if(node.nodeType===3){
      change(node,'text',node.data,v=>{node.data=v});
    } else if(node.nodeType===1&&!node.matches(excluded)){
      for(const key of attributes)if(node.hasAttribute(key))change(node,key,node.getAttribute(key),v=>node.setAttribute(key,v));
      for(const child of node.childNodes)visit(child);
    }
  }
  // Only inspect changed UI nodes, never rescan the page for timer or video frames.
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.target.parentElement?.closest(excluded))continue;
      if(record.type==='childList'){
        if(!record.target.matches(excluded))for(const child of record.addedNodes)visit(child);
      }else visit(record.target);
    }
  });
  const originalTitle=document.title;
  function render(){
    lang=preference==='auto'?system:preference;
    document.documentElement.lang=lang;
    document.title=originalTitle.replace('螢幕錄影工具 Pro 進階版',t('螢幕錄影工具 Pro 進階版'));
    trigger.querySelector('span').textContent=languages[lang];
    trigger.title=panel.firstElementChild.textContent=t('介面語言');
    panel.lastElementChild.replaceChildren();
    for(const [code,name] of Object.entries({auto:t('跟隨系統'),...languages})){
      const item=document.createElement('button');
      item.type='button';item.dataset.language=code;item.textContent=name;
      item.setAttribute('aria-pressed',String(code===preference));
      if(code==='auto'){
        const note=document.createElement('small');
        note.textContent=t('系統語言')+' · '+languages[system];item.append(note);
      }else item.lang=code;
      item.onclick=async()=>{
        close();trigger.focus();trigger.disabled=true;
        try{await bridge.setLanguage(code);preference=code;render()}
        catch{window.alert(t('無法儲存語言設定'))}
        finally{trigger.disabled=false}
      };
      panel.lastElementChild.append(item);
    }
    observer.disconnect();
    visit(document.body);
    observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributeFilter:attributes});
  }
  render();
  window.recorderTranslate=t;
}
})();

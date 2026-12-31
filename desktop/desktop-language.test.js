const {test} = require('node:test');
const assert = require('node:assert/strict');
const {languages, detect, translate} = require('../assets/desktop-language.js');
test('system language including Chinese script overrides', () => {
  for (const [locale, expected] of Object.entries({
    'zh-HK':'zh-TW', 'zh-MO':'zh-TW', zh_TW:'zh-TW', 'zh-Hant-CN':'zh-TW',
    'zh-CN':'zh-CN', 'zh-SG':'zh-CN', 'zh-Hans-TW':'zh-CN', 'ja-JP':'ja',
    'ko-KR':'ko', 'en-GB':'en', 'fr-FR':'en', '':'en'
  })) assert.equal(detect(locale),expected,locale);
});
test('source language, each supported translation and recording paths', () => {
  assert.deepEqual(Object.keys(languages).map(lang=>translate('錄製設定',lang)),
    ['錄製設定','Recording settings','录制设置','録画設定','녹화 설정']);
  for(const lang of Object.keys(languages)){
    for(const path of ['C:\\錄影中\\暫停.mp4','/Users/錄影中/暫停.mp4']){
      assert.ok(translate('已儲存：'+path,lang).endsWith(path));
    }
  }
});

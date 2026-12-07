// Yapay zeka sesi: hem ana süreçte hem ses motorunda kullanılan küçük yardımcılar.

// Dil verilmemişse tahmin et: Türkçe harf ya da sık Türkçe kelime varsa Türkçe
const TR_WORDS = /\b(ve|bir|bu|da|de|ne|için|ile|çok|gibi|ama|sen|ben|biz|mi|mı|var|yok|nasıl|neden|şimdi|evet|hayır)\b/i;
const detectLanguage = (text) => (/[çğıöşüÇĞİÖŞÜ]/.test(text) || TR_WORDS.test(text) ? 'tr' : 'en');

// Kokoro sesleri "af_heart" gibi adlanır (a/b = Amerikan/İngiliz, f/m = kadın/erkek). Sadece İngilizce okur.
const isKokoroVoice = (voice) => /^[ab][fm]_/.test(voice || '');

module.exports = { detectLanguage, isKokoroVoice };

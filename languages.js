const catalog = {
  hi: ['हिन्दी', 'Hindi'],
  en: ['English', 'English'],
  hr: ['हरियाणवी', 'Haryanvi'],
  bn: ['বাংলা', 'Bengali'],
  gu: ['ગુજરાતી', 'Gujarati'],
  kn: ['ಕನ್ನಡ', 'Kannada'],
  ml: ['മലയാളം', 'Malayalam'],
  mr: ['मराठी', 'Marathi'],
  od: ['ଓଡ଼ିଆ', 'Odia'],
  pa: ['ਪੰਜਾਬੀ', 'Punjabi'],
  ta: ['தமிழ்', 'Tamil'],
  te: ['తెలుగు', 'Telugu'],
  as: ['অসমীয়া', 'Assamese'],
  brx: ['बड़ो', 'Bodo'],
  doi: ['डोगरी', 'Dogri'],
  kok: ['कोंकणी', 'Konkani'],
  ks: ['کٲشُر', 'Kashmiri'],
  mai: ['मैथिली', 'Maithili'],
  mni: ['ꯃꯤꯇꯩꯂꯣꯟ', 'Manipuri'],
  ne: ['नेपाली', 'Nepali'],
  sa: ['संस्कृतम्', 'Sanskrit'],
  sat: ['ᱥᱟᱱᱛᱟᱲᱤ', 'Santali'],
  sd: ['सिन्धी', 'Sindhi'],
  ur: ['اردو', 'Urdu']
};

export const languages = Object.fromEntries(Object.entries(catalog).map(([code, [label]]) => [code, label]));
export const englishNames = Object.fromEntries(Object.entries(catalog).map(([code, [, name]]) => [code, name]));

export function bcp47(code) {
  if (code === 'hr') return 'bgc';
  if (code === 'od') return 'or';
  return code;
}

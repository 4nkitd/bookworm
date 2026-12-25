import { expect, test } from 'bun:test';
import books from '../public/books.json';
import sources from '../public/sources.txt' with { type: 'text' };

const reviewed = {
  gita: [
    ['2.47', 1, 'guarantee|without demanding|someone else', 'भरोसा|माँग किए बिना|किसी और', 'पक्की बात|माँगे बिना|किसे और'],
    ['2.14', 0, 'pass|predicted|pleasant', 'बीत|अंदाज़ा|सुख', 'बीत|अंदाज़ा|सुख'],
    ['2.22', 2, 'memories|duties|Bodies', 'यादों|ज़िम्मेदारियों|शरीरों', 'यादां|ज़िम्मेदारियां|शरीरां'],
    ['2.48', 0, 'Steadiness|Speed|certain', 'स्थिर|जल्दी|तय', 'थिर|झट|ज़रूर'],
    ['2.50', 1, 'reward|Skill|break', 'फल|कुशलता|छुट्टी', 'फल|हुनर|छुट्टी']
  ],
  veda: [
    ['1.1.1', 1, 'king|priest|sea', 'राजा|पुरोहित|समुद्र', 'राजा|पुरोहित|समंदर'],
    ['1.1.9', 2, 'neighbors|teacher|father', 'पड़ोसियों|गुरु|पिता', 'पड़ोसियां|गुरु|बापू'],
    ['3.62.10', 0, 'thoughts|songs|journeys', 'बुद्धि|गीतों|यात्राओं', 'बुद्धि|गीतां|यात्रां'],
    ['10.191.2', 1, 'leader|understanding|silence', 'नेता|समझ|चुप', 'नेता|समझ|चुप'],
    ['10.191.4', 2, 'contest|land|together', 'मुकाबला|ज़मीन|सुख', 'मुकाबला|ज़मीन|सुख']
  ],
  upanishads: [
    ['1', 0, 'wealth|world|enjoy', 'धन|दुनिया|आनंद', 'धन|दुनिया|आनंद'],
    ['2', 2, 'waiting|avoiding|duties', 'इंतज़ार|बचते|कर्तव्य', 'बाट|बचदे|फ़र्ज़'],
    ['5', 1, 'Yesterday|Inside|Light', 'बीता|भीतर|रोशनी', 'बीत्या|भीतर|उजाला'],
    ['6', 0, 'Aversion|Interest|Awareness', 'घृणा|दिलचस्पी|बोध', 'नफरत|दिलचस्पी|एहसास'],
    ['7', 2, 'Hope|Hunger|Confusion', 'आशा|भूख|भ्रम', 'आस|भूख|भरम']
  ]
};

test('catalog includes all three books in reading order', () => {
  expect(books.map(book => book.id)).toEqual(Object.keys(reviewed));
});

for (const book of books) {
  const work = book.id === 'upanishads' ? 'Isha Upanishad' : book.title;
  const rows = reviewed[book.id];
  test(`${book.id} metadata, lesson order and sources`, () => {
    expect(book.title).toMatch(/\S/);
    expect(book.subtitle).toMatch(/\S/);
    const verses = rows.map(([verse]) => verse);
    expect(book.lessons.map(lesson => lesson.reference)).toEqual(verses.map(verse => `${work} ${verse}`));
    const section = sources.split(/\r?\n\r?\n/).find(text => text.startsWith(`${work} `));
    expect(section.split(/\r?\n/)[0]).toBe(`${work} ${verses.join(', ')}`);
    expect(section).toMatch(/^https:\/\/github\.com\/\S+$/m);
  });

  for (const [index, lesson] of book.lessons.entries()) {
    test(`${lesson.reference} passages, answer and reviewed choice order`, () => {
      expect(lesson.title).toMatch(/\S/);
      expect(lesson.sanskrit).toMatch(/\p{Script=Devanagari}/u);
      const [, answer, en, hi, hr] = rows[index];
      expect(lesson.answer).toBe(answer);
      expect(Object.keys(lesson.quiz).sort()).toEqual(['hi', 'hr']);
      expect(lesson.quiz.hi.question).not.toBe(lesson.quiz.hr.question);
      for (const [lang, keywords] of Object.entries({ en, hi, hr })) {
        const { question, choices } = lang === 'en' ? lesson : lesson.quiz[lang];
        const script = lang === 'en' ? /[a-z]/i : /\p{Script=Devanagari}/u;
        expect(question).toEndWith('?');
        expect(choices).toHaveLength(3);
        expect(new Set(choices).size).toBe(3);
        for (const text of [lesson[lang], question, ...choices]) expect(text).toMatch(script);
        keywords.split('|').forEach((keyword, i) => expect(choices[i]).toContain(keyword));
      }
    });
  }
}

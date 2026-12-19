export type Testament = "Old" | "New";

export interface CanonicalBook {
  number: number;
  canonicalId: string;
  name: string;
  nameSw: string;
  testament: Testament;
}

const CANONICAL_DATA: readonly Omit<CanonicalBook, "nameSw">[] = [
  { number: 1, canonicalId: "GEN", name: "Genesis", testament: "Old" },
  { number: 2, canonicalId: "EXO", name: "Exodus", testament: "Old" },
  { number: 3, canonicalId: "LEV", name: "Leviticus", testament: "Old" },
  { number: 4, canonicalId: "NUM", name: "Numbers", testament: "Old" },
  { number: 5, canonicalId: "DEU", name: "Deuteronomy", testament: "Old" },
  { number: 6, canonicalId: "JOS", name: "Joshua", testament: "Old" },
  { number: 7, canonicalId: "JDG", name: "Judges", testament: "Old" },
  { number: 8, canonicalId: "RUT", name: "Ruth", testament: "Old" },
  { number: 9, canonicalId: "1SA", name: "1 Samuel", testament: "Old" },
  { number: 10, canonicalId: "2SA", name: "2 Samuel", testament: "Old" },
  { number: 11, canonicalId: "1KI", name: "1 Kings", testament: "Old" },
  { number: 12, canonicalId: "2KI", name: "2 Kings", testament: "Old" },
  { number: 13, canonicalId: "1CH", name: "1 Chronicles", testament: "Old" },
  { number: 14, canonicalId: "2CH", name: "2 Chronicles", testament: "Old" },
  { number: 15, canonicalId: "EZR", name: "Ezra", testament: "Old" },
  { number: 16, canonicalId: "NEH", name: "Nehemiah", testament: "Old" },
  { number: 17, canonicalId: "EST", name: "Esther", testament: "Old" },
  { number: 18, canonicalId: "JOB", name: "Job", testament: "Old" },
  { number: 19, canonicalId: "PSA", name: "Psalms", testament: "Old" },
  { number: 20, canonicalId: "PRO", name: "Proverbs", testament: "Old" },
  { number: 21, canonicalId: "ECC", name: "Ecclesiastes", testament: "Old" },
  { number: 22, canonicalId: "SNG", name: "Song of Solomon", testament: "Old" },
  { number: 23, canonicalId: "ISA", name: "Isaiah", testament: "Old" },
  { number: 24, canonicalId: "JER", name: "Jeremiah", testament: "Old" },
  { number: 25, canonicalId: "LAM", name: "Lamentations", testament: "Old" },
  { number: 26, canonicalId: "EZK", name: "Ezekiel", testament: "Old" },
  { number: 27, canonicalId: "DAN", name: "Daniel", testament: "Old" },
  { number: 28, canonicalId: "HOS", name: "Hosea", testament: "Old" },
  { number: 29, canonicalId: "JOL", name: "Joel", testament: "Old" },
  { number: 30, canonicalId: "AMO", name: "Amos", testament: "Old" },
  { number: 31, canonicalId: "OBA", name: "Obadiah", testament: "Old" },
  { number: 32, canonicalId: "JON", name: "Jonah", testament: "Old" },
  { number: 33, canonicalId: "MIC", name: "Micah", testament: "Old" },
  { number: 34, canonicalId: "NAM", name: "Nahum", testament: "Old" },
  { number: 35, canonicalId: "HAB", name: "Habakkuk", testament: "Old" },
  { number: 36, canonicalId: "ZEP", name: "Zephaniah", testament: "Old" },
  { number: 37, canonicalId: "HAG", name: "Haggai", testament: "Old" },
  { number: 38, canonicalId: "ZEC", name: "Zechariah", testament: "Old" },
  { number: 39, canonicalId: "MAL", name: "Malachi", testament: "Old" },
  { number: 40, canonicalId: "MAT", name: "Matthew", testament: "New" },
  { number: 41, canonicalId: "MRK", name: "Mark", testament: "New" },
  { number: 42, canonicalId: "LUK", name: "Luke", testament: "New" },
  { number: 43, canonicalId: "JHN", name: "John", testament: "New" },
  { number: 44, canonicalId: "ACT", name: "Acts", testament: "New" },
  { number: 45, canonicalId: "ROM", name: "Romans", testament: "New" },
  { number: 46, canonicalId: "1CO", name: "1 Corinthians", testament: "New" },
  { number: 47, canonicalId: "2CO", name: "2 Corinthians", testament: "New" },
  { number: 48, canonicalId: "GAL", name: "Galatians", testament: "New" },
  { number: 49, canonicalId: "EPH", name: "Ephesians", testament: "New" },
  { number: 50, canonicalId: "PHP", name: "Philippians", testament: "New" },
  { number: 51, canonicalId: "COL", name: "Colossians", testament: "New" },
  { number: 52, canonicalId: "1TH", name: "1 Thessalonians", testament: "New" },
  { number: 53, canonicalId: "2TH", name: "2 Thessalonians", testament: "New" },
  { number: 54, canonicalId: "1TI", name: "1 Timothy", testament: "New" },
  { number: 55, canonicalId: "2TI", name: "2 Timothy", testament: "New" },
  { number: 56, canonicalId: "TIT", name: "Titus", testament: "New" },
  { number: 57, canonicalId: "PHM", name: "Philemon", testament: "New" },
  { number: 58, canonicalId: "HEB", name: "Hebrews", testament: "New" },
  { number: 59, canonicalId: "JAS", name: "James", testament: "New" },
  { number: 60, canonicalId: "1PE", name: "1 Peter", testament: "New" },
  { number: 61, canonicalId: "2PE", name: "2 Peter", testament: "New" },
  { number: 62, canonicalId: "1JN", name: "1 John", testament: "New" },
  { number: 63, canonicalId: "2JN", name: "2 John", testament: "New" },
  { number: 64, canonicalId: "3JN", name: "3 John", testament: "New" },
  { number: 65, canonicalId: "JUD", name: "Jude", testament: "New" },
  { number: 66, canonicalId: "REV", name: "Revelation", testament: "New" },
];

const SWAHILI_BOOK_NAMES = [
  "Mwanzo", "Kutoka", "Mambo ya Walawi", "Hesabu", "Kumbukumbu la Torati",
  "Yoshua", "Waamuzi", "Ruthu", "1 Samweli", "2 Samweli", "1 Wafalme",
  "2 Wafalme", "1 Mambo ya Nyakati", "2 Mambo ya Nyakati", "Ezra",
  "Nehemia", "Esta", "Ayubu", "Zaburi", "Mithali", "Mhubiri",
  "Wimbo Ulio Bora", "Isaya", "Yeremia", "Maombolezo", "Ezekieli",
  "Danieli", "Hosea", "Yoeli", "Amosi", "Obadia", "Yona", "Mika",
  "Nahumu", "Habakuki", "Sefania", "Hagai", "Zekaria", "Malaki",
  "Mathayo", "Marko", "Luka", "Yohana", "Matendo ya Mitume", "Warumi",
  "1 Wakorintho", "2 Wakorintho", "Wagalatia", "Waefeso", "Wafilipi",
  "Wakolosai", "1 Wathesalonike", "2 Wathesalonike", "1 Timotheo",
  "2 Timotheo", "Tito", "Filemoni", "Waebrania", "Yakobo", "1 Petro",
  "2 Petro", "1 Yohana", "2 Yohana", "3 Yohana", "Yuda", "Ufunuo",
];

export const CANONICAL_BOOKS: readonly CanonicalBook[] = CANONICAL_DATA.map(
  (book, index) => ({
    ...book,
    nameSw: SWAHILI_BOOK_NAMES[index],
  }),
);

export const OLD_TESTAMENT_BOOK_COUNT = 39;
export const NEW_TESTAMENT_BOOK_COUNT = 27;

export function getCanonicalBook(number: number): CanonicalBook | undefined {
  return CANONICAL_BOOKS[number - 1]?.number === number
    ? CANONICAL_BOOKS[number - 1]
    : undefined;
}

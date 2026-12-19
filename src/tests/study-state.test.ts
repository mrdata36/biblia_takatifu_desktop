import assert from "node:assert/strict";
import test from "node:test";
import {
  hasStudyBookmark,
  recordRecentPassage,
  toggleStudyBookmark,
} from "../renderer/src/study-state";
import type { StudyPassage } from "../renderer/src/study-state";

const genesisChapter: StudyPassage = {
  translationId: "kjv",
  bookNumber: 1,
  chapterNumber: 1,
  verseNumber: null,
  recordedAt: 1,
};

test("reading history keeps the newest entry for each chapter", () => {
  const updated = recordRecentPassage(
    [
      genesisChapter,
      {
        ...genesisChapter,
        translationId: "suv",
        verseNumber: 4,
        recordedAt: 2,
      },
    ],
    { ...genesisChapter, verseNumber: 16, recordedAt: 3 },
  );

  assert.equal(updated.length, 2);
  assert.deepEqual(updated[0], {
    ...genesisChapter,
    verseNumber: 16,
    recordedAt: 3,
  });
  assert.equal(updated[1].translationId, "suv");
});

test("bookmarks toggle exact verses separately from chapter bookmarks", () => {
  const verse = { ...genesisChapter, verseNumber: 16, recordedAt: 2 };
  const added = toggleStudyBookmark([genesisChapter], verse);

  assert.equal(added.added, true);
  assert.equal(added.bookmarks.length, 2);
  assert.equal(hasStudyBookmark(added.bookmarks, verse), true);

  const removed = toggleStudyBookmark(added.bookmarks, verse);
  assert.equal(removed.added, false);
  assert.deepEqual(removed.bookmarks, [genesisChapter]);
});

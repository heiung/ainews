import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  addHistoryItem, applyImportedStoreSnapshot, clearBookmarks, getBookmarks,
  getHistory, getStoryQaForBriefing, getStoryQaMetaForBriefing,
  removeHistoryWithUndo, restoreBookmarks, saveStoryQaThread, toggleBookmark,
} from '../js/storage.js';

const briefings = [
  { id: 'a', createdAt: '2026-03-02' },
  { id: 'b', createdAt: '2026-03-01' },
];

beforeEach(() => {
  applyImportedStoreSnapshot({ history: briefings, bookmarks: [], storyQa: {} });
  for (const { id } of briefings) {
    saveStoryQaThread(id, 'story', [{ question: id, answer: 'ok' }], { title: id });
  }
});

test('undo restores the deleted conversation and keeps later edits to other stories', () => {
  const { undo } = removeHistoryWithUndo('b');
  assert.deepEqual(getStoryQaForBriefing('b'), {});
  saveStoryQaThread('a', 'story', [{ question: 'new', answer: 'ok' }]);
  undo();
  assert.deepEqual(getHistory(), briefings);
  assert.equal(getStoryQaForBriefing('a').story[0].question, 'new');
  assert.equal(getStoryQaForBriefing('b').story[0].question, 'b');
  assert.equal(getStoryQaMetaForBriefing('b').story.title, 'b');
});

test('undoing one deletion does not undo another', () => {
  const first = removeHistoryWithUndo('a');
  const second = removeHistoryWithUndo('b');
  assert.deepEqual(first.undo(), [briefings[0]]);
  assert.deepEqual(getStoryQaForBriefing('b'), {});
  assert.deepEqual(second.undo(), briefings);
});

test('undo after clearing history keeps newly added briefings', () => {
  const { undo } = removeHistoryWithUndo();
  const latest = { id: 'c', createdAt: '2026-03-03' };
  addHistoryItem(latest);
  assert.deepEqual(undo(), [latest, ...briefings]);
  assert.equal(getStoryQaForBriefing('a').story.length, 1);
  assert.equal(getStoryQaForBriefing('b').story.length, 1);
});

test('undo never toggles off an item saved again in the meantime', () => {
  toggleBookmark({ storyKey: 'a', savedAt: '2026-03-01' });
  const snapshot = getBookmarks();
  clearBookmarks();
  const updated = { storyKey: 'a', savedAt: '2026-03-02' };
  toggleBookmark(updated);
  assert.deepEqual(restoreBookmarks(snapshot), [updated]);
});

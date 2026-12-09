import assert from 'node:assert/strict';
import {test} from 'node:test';
import {advanceVisualProgress, progressEta, progressReading} from '../src/queue/featureProgress.ts';

const advance = (current, observed) => {
  for (let tick = 0; tick < 2000; tick++) current = advanceVisualProgress(current, observed, true);
  return current;
};

test('sparse progress starts moving and holds at the cap for each phase', () => {
  const opening = advanceVisualProgress(2, 0, true);
  assert.ok(opening > 2 && opening < 60);
  const early = advance(opening, 0);
  assert.ok(early > 59 && early <= 60);
  assert.equal(advanceVisualProgress(early, 25, false), early);
  const late = advance(early, 52);
  assert.ok(late > 79 && late <= 80);
  assert.equal(advanceVisualProgress(late, 92, true), 92);
  assert.equal(advanceVisualProgress(92, 100, true), 99);
});

test('download stages advance the visual bar while preserving source measurements', () => {
  const first = progressReading({percent:100,download:{stage:'downloading',stream:1,streams:2}});
  const second = progressReading({percent:0,download:{stage:'downloading',stream:2,streams:2}});
  assert.deepEqual(first, {observed:35,percent:100});
  assert.deepEqual(second, {observed:35,percent:0});
  assert.deepEqual(progressReading({percent:null,download:{stage:'merging'}}), {observed:72,percent:undefined});
  assert.deepEqual(progressReading({percent:Infinity}), {observed:0,percent:undefined});
});

test('ETA requires a reported estimate or enough measured conversion progress', () => {
  const transfer = {status:'running',download:{stage:'downloading',eta:12}};
  assert.equal(progressEta(transfer, 10_000), 12);
  assert.equal(progressEta({...transfer,download:{...transfer.download,stream:1,streams:2}}, 10_000), undefined);
  assert.equal(progressEta({...transfer,download:{...transfer.download,stream:2,streams:2}}, 10_000), 12);
  assert.equal(progressEta({...transfer,download:{stage:'downloading',eta:Infinity}}, 10_000), undefined);
  assert.equal(progressEta({...transfer,download:{stage:'finalizing',eta:12}}, 10_000), undefined);
  assert.equal(progressEta({...transfer,status:'cancelling'}, 10_000), undefined);
  assert.equal(progressEta({status:'running',percent:null}, 10_000), undefined);
  const conversion = {status:'running',startedAt:0,percent:25,conversion:{phase:'running',duration:40,seconds:10}};
  assert.equal(progressEta(conversion, 1000), undefined);
  assert.equal(progressEta(conversion, 10_000), 30);
  assert.equal(progressEta({...conversion,percent:99}, 10_000), 30);
});

test('page-based ETA uses completed work and disappears when there is too little data or no work left', () => {
  const entry = {status:'running',startedAt:0,percent:80};
  const job = (pagesDone, pagesTotal) => ({...entry,conversion:{phase:'running',pagesDone,pagesTotal}});
  assert.equal(progressEta(job(2, 10), 5000), 20);
  for (const [done,total] of [[0,10],[1,10],[10,10],[11,10],[2,null]]) {
    assert.equal(progressEta(job(done,total), 5000), undefined);
  }
  assert.equal(progressEta({...entry,conversion:{phase:'verifying',pagesDone:2,pagesTotal:10}}, 5000), undefined);
});

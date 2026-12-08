import assert from 'node:assert/strict';
import test from 'node:test';
import {FeatureResults} from '../src/queue/featureResults.ts';
import {Scheduler} from '../src/queue/scheduler.ts';

const tick = () => new Promise(resolve => setImmediate(resolve));
const metadata = {type:'Images to PDF', title:'Existing images', source:'C:\\input.jpg', destination:'C:\\planned.pdf'};

test('latest per-feature result follows terminal outcomes and survives cancellation and Queue clearing', async () => {
  const queue = new Scheduler(), results = new FeatureResults();
  queue.onTerminal(entry => results.accept(entry));
  const first = queue.submit(metadata, {run:async (_signal, update) => update({stage:'Publishing',percent:null,destination:'C:\\actual.pdf'})});
  await tick();
  assert.equal(results.getSnapshot()['Images to PDF'].destination, 'C:\\actual.pdf');

  let fail;
  const second = queue.submit(metadata, {run:() => new Promise((_resolve, reject) => {fail=reject;})});
  const waiting = queue.submit(metadata, {run:async () => assert.fail('Waiting job should be cancelled')});
  queue.cancel(waiting);
  assert.equal(results.getSnapshot()['Images to PDF'].id, first);
  fail(Error('Choose a new destination.'));
  await tick();
  assert.equal(results.getSnapshot()['Images to PDF'].id, second);
  assert.equal(results.getSnapshot()['Images to PDF'].error, 'Choose a new destination.');

  const running = queue.submit(metadata, {run:signal => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(Error('Cancelled.')), {once:true});
  })});
  queue.cancel(running);
  await tick();
  queue.clearFinished();
  assert.deepEqual(queue.getSnapshot(), []);
  assert.equal(results.getSnapshot()['Images to PDF'].id, second);

  results.fail('Downloader', 'Inspect the browser source again.');
  results.fail('Images to PDF', 'Choose a readable image.');
  assert.deepEqual(queue.getSnapshot(), []);
  assert.equal(results.getSnapshot().Downloader.error, 'Inspect the browser source again.');
  assert.equal(results.getSnapshot()['Images to PDF'].error, 'Choose a readable image.');
  const final = queue.submit(metadata, {run:async () => {}});
  await tick();
  assert.equal(results.getSnapshot()['Images to PDF'].id, final);
  assert.equal(results.getSnapshot()['Images to PDF'].status, 'completed');
});

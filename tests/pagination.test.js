import test from 'node:test';
import assert from 'node:assert/strict';
import {paginate} from '../src/pagination.js';
test('large libraries render bounded pages and clamp after deletions', () => {
  const items = Array.from({length:101},(_,i)=>i);
  assert.equal(paginate(items).items.length,50);
  assert.deepEqual(paginate(items,3).items,[100]);
  assert.equal(paginate(items.slice(0,50),3).page,1);
  assert.deepEqual(paginate([],5),{page:1,pages:1,items:[]});
  assert.equal(items.length,101);
});

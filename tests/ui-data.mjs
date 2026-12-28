import {test} from "node:test";
import assert from "node:assert/strict";
import {parseSavedTrips,parseFavoriteIds} from "../app/lib/local-cache.ts";
import {spendingTotals} from "../app/lib/spending.ts";
import {samples} from "../app/model.ts";
test("malformed browser data cannot crash demo/dashboard",()=>{
  for(const raw of [null,"oops","{}","[null]","[{}]"])assert.equal(parseSavedTrips(raw),null);
  assert.deepEqual(parseSavedTrips("[]"),[]);
  const trips=samples();assert.deepEqual(parseSavedTrips(JSON.stringify(trips)),trips);
  assert.deepEqual(parseFavoriteIds("oops"),[]);
  assert.deepEqual(parseFavoriteIds('["a","a",null,1,"b"]'),["a","b"]);
});
test("spending totals include unknown legacy categories as Other",()=>{
  const {total,totals}=spendingTotals([{amount:101,category:"Ăn uống"},{amount:50,category:"old category"},{amount:1}]);
  assert.equal(total,152);assert.equal(totals["Ăn uống"],101);assert.equal(totals["Khác"],51);
});

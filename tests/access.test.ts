import assert from "node:assert/strict";
import {test} from "node:test";
import {canExport,licence} from "../lib/access";

test("three distinct confirmed installments reach ownership", () => {
  assert.equal(licence(0,false,false),"Awaiting payment");
  assert.equal(licence(2000,false,false),"Installment access");
  assert.equal(licence(4000,false,false),"Installment access");
  assert.equal(licence(6000,false,false),"Owned");
});

test("missed installment and cancellation pause export", () => {
  assert.equal(canExport(licence(2000,true,false)),false);
  assert.equal(canExport(licence(4000,false,true)),false);
  assert.equal(canExport(licence(4000,false,false)),true);
  assert.equal(licence(6000,false,true),"Owned");
});

test("refund reduces ownership below the permanent threshold", () => {
  assert.equal(licence(5999,false,false),"Installment access");
  assert.equal(licence(0,false,false),"Awaiting payment");
});

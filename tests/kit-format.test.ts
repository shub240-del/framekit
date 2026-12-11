import assert from "node:assert/strict";
import { test } from "node:test";
import { parseKit } from "../lib/kit-format";

const draft = {
  name:" Orchard ",
  prefix:"Orchard Launch",
  outputs:[{name:"Email Header",width:800,height:320}],
};

test("kit filenames and dimensions are normalized", () => {
  assert.deepEqual(parseKit(draft),{
    name:"Orchard",prefix:"orchard-launch",outputs:[{name:"email-header",width:800,height:320}],
  });
});

test("kits reject unsafe names, duplicate filename labels and expensive output dimensions", () => {
  assert.equal(parseKit({...draft,prefix:"../.."}),null);
  assert.equal(parseKit({...draft,outputs:[...draft.outputs,{name:"email-header",width:128,height:128}]}),null);
  assert.equal(parseKit({...draft,outputs:[{name:"header",width:8192,height:320}]}),null);
});

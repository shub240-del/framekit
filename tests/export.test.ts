import assert from "node:assert/strict";
import {test} from "node:test";
import sharp from "sharp";
import {unzipSync} from "fflate";
import {crop,exportImages,formats} from "../lib/export";

test("focal point reaches the edge without exceeding image bounds", () => {
  assert.deepEqual(crop(200,100,1,1,0),{width:100,height:100,left:100,top:0});
});

test("authorized export implementation generates each exact preset and strips source metadata", async () => {
  const png = await sharp({create:{width:200,height:120,channels:3,background:"#ace"}}).png().toBuffer();
  const files = unzipSync(await exportImages(png,0.2,0.8));
  assert.equal(Object.keys(files).length,3);
  for (const {name,width,height} of formats) {
    const metadata = await sharp(files[`framekit-${name}-${width}x${height}.jpg`]).metadata();
    assert.equal(metadata.width,width);
    assert.equal(metadata.height,height);
    assert.equal(metadata.exif,undefined);
  }
});

test("a client kit controls filenames and output dimensions", async () => {
  const png = await sharp({create:{width:200,height:120,channels:3,background:"#ace"}}).png().toBuffer();
  const zip = unzipSync(await exportImages(png,0.5,0.5,[{name:"header",width:800,height:320}],"orchard-launch"));
  assert.deepEqual(Object.keys(zip),["orchard-launch-header-800x320.jpg"]);
  const metadata = await sharp(zip["orchard-launch-header-800x320.jpg"]).metadata();
  assert.deepEqual([metadata.width,metadata.height],[800,320]);
});

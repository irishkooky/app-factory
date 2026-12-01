import assert from "node:assert/strict";
import { testCase } from "../../lib/test-case.ts";
import {
  classificationRelation,
  extractClassification,
  extractSakeTypes,
  extractVolumeMl,
  parsePolishingRatio,
} from "./normalize.ts";

testCase(
  "正規化の単体例: ４５％、四割五分、磨き二割三分 は 45 または 23。450ml は容量 450 で歩合ではない。純米大吟醸 は吟醸との衝突ではない。生酛 は生酒ではない。",
  () => {
    assert.equal(parsePolishingRatio("４５％").ratio, "45");
    assert.equal(parsePolishingRatio("四割五分").ratio, "45");
    assert.equal(parsePolishingRatio("磨き二割三分").ratio, "23");
    assert.equal(parsePolishingRatio("450ml").ratio, "");
    assert.equal(parsePolishingRatio("450ml").ambiguous, false);
    assert.equal(extractVolumeMl("450ml"), "450");
    assert.equal(extractClassification("純米大吟醸"), "純米大吟醸");
    assert.notEqual(extractClassification("純米大吟醸"), "吟醸");
    assert.equal(classificationRelation("純米大吟醸", "純米大吟醸"), "match");
    assert.equal(classificationRelation("純米大吟醸", "吟醸"), "neutral");
    assert.equal(extractSakeTypes("生酛").has("生酒"), false);
    assert.equal(extractSakeTypes("生酛").has("生酛"), true);
    assert.equal(parsePolishingRatio("十割").ratio, "");
    assert.equal(parsePolishingRatio("二十年").ratio, "");
    assert.deepEqual([...extractSakeTypes("うすにごり")], ["うすにごり"]);
    assert.deepEqual([...extractSakeTypes("生原酒")].sort(), ["原酒", "生酒"]);
    assert.equal(extractSakeTypes("生詰").has("生酒"), false);
    assert.equal(extractSakeTypes("生貯蔵").has("生酒"), false);
  },
);

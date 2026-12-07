// tools/check-stage.mjs — 校验某个阶段的课时（只读，不写文件）：node tools/check-stage.mjs <阶段id>
import { checkStage } from './build.mjs';

const stageId = process.argv[2];
if (!stageId) { console.log('用法：node tools/check-stage.mjs <阶段id>'); process.exit(1); }
const issues = checkStage(stageId);
if (!issues.length) { console.log('阶段 ' + stageId + ' 全部通过。'); process.exit(0); }
console.log('阶段 ' + stageId + ' 有 ' + issues.length + ' 个问题：');
issues.forEach(function (m) { console.log('- ' + m); });
process.exit(1);

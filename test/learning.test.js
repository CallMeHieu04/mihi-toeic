const {test} = require('node:test');
const assert = require('node:assert/strict');
const {build,advanceWord} = require('../lib/learning');

test('Vocabulary progresses only on due days across month and year boundaries',()=>{
  const items=[{id:'card',reviewDueDate:'2026-12-31',notified:true}];
  const dates=['2026-12-31','2027-01-03','2027-01-10','2027-01-24','2027-02-23'];
  for(const [i,today] of dates.entries()) {
    assert.equal(items[0].reviewDueDate,today);
    advanceWord(items,'card',today);
    if(i<4) {
      assert.equal(items[0].notified,false);
      advanceWord(items,'card',today);
      assert.equal(items[0].stage,i+1);
    }
  }
  assert.deepEqual(items,[]);
});

test('Only recent graded attempts inform priorities, empty and small samples are not ranked',()=>{
  const history=['2026-12-01T16:59:59Z','2026-12-01T17:00:00Z'].map((date,i)=>({
    date,type:'test',breakdown:{[i+1]:{correct:0,wrong:5,skipped:0},3:{correct:1,wrong:3,skipped:15}}
  }));
  history.push({date:'2026-12-31T01:00:00Z',type:'test',score:990});
  const data=build({history},'2026-12-31');
  assert.deepEqual(data.weak,[2]);
  assert.equal(data.parts[0].accuracy,null);
  assert.equal(data.parts[2].accuracy,25);
  assert.equal(data.plan[0].tasks[0].part,2);
  assert.equal(data.latest,null);
  assert.equal(data.plan[1].date,'2027-01-01');
});

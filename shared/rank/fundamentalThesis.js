// Interpret only traced observations. Missing evidence has its own section and never earns credit.
export function thesis(report) {
  const supporting = [], opposing = [], revisit = [];
  const metrics = new Map(report.findings.map(x => [x.key,x]));
  const value = k => metrics.get(k)?.value;
  function add(target, text, ...keys) {
    const ids = keys.map(k => metrics.get(k)?.id);
    if (ids.length && ids.every(Boolean)) target.push({ text, evidence:ids });
  }
  function direction(k, up, down, reversed = false) {
    if (value(k) > 0) add(reversed ? opposing : supporting, up, k);
    if (value(k) < 0) add(reversed ? supporting : opposing, down, k);
  }
  const profit = report.facts.find(x => x.end === report.period && x.field === 'profit');
  const prior = report.facts.find(x => x.end !== report.period && x.field === 'profit');
  if (profit?.value < 0) opposing.push({ text:'The latest year ended in a loss.', evidence:[profit.id] });
  if (profit?.value > 0 && prior?.value < 0) {
    add(supporting, 'The business returned to profit from a loss. A percentage growth rate would mislead.', 'profitChange');
    add(revisit, 'Check whether the next comparable period stays profitable.', 'profitChange');
  }
  direction('salesGrowth', 'Reported revenue increased.', 'Reported revenue contracted.');
  direction('profitGrowth', 'Reported profit rose.', 'Reported profit declined.');
  direction('continuingGrowth', 'Continuing profit rose.', 'Continuing profit declined.');
  if (value('profitGrowth') > 0 && value('continuingGrowth') <= 0) {
    add(opposing, 'The headline gain did not carry through to continuing operations.', 'profitGrowth','continuingGrowth');
    add(revisit, 'Check whether continuing profit grows in the next comparable filing.', 'continuingGrowth');
  }
  if (value('conversion') >= 1) add(supporting, 'Operating cash covered reported profit.', 'conversion');
  if (value('conversion') < 1) {
    add(opposing, 'Operating cash fell short of reported profit.', 'conversion');
    add(revisit, 'Recheck collection and inventory movements when the next cash flow statement arrives.', 'conversion');
  }
  direction('free', 'Cash remained after capital expenditure.', 'Capital expenditure exceeded operating cash.');
  direction('nnpaMove', 'Net bad loans rose as a share of lending.', 'The net bad loan ratio declined.', true);
  direction('capitalMove', 'The capital ratio increased.', 'The capital ratio declined.');
  if (value('advancesGrowth') > value('depositGrowth')) {
    add(opposing, 'Advances grew faster than deposits.', 'advancesGrowth','depositGrowth');
  }
  if (metrics.has('capitalMove')) add(revisit, 'Recheck capital and loan quality in the next standalone disclosure.', 'capitalMove');
  if (metrics.has('pe')) add(revisit, 'Recalculate the multiple after the next earnings release or share adjustment.', 'pe');
  if (!revisit.length && metrics.has('profitChange')) add(revisit, 'Compare the next annual profit with this year and review exceptional items.', 'profitChange');
  const questions = report.missing.map(x => x.label);
  return { supporting, opposing, revisit, questions,
    scope:'Research only. No stock recommendation or sector score. A missing risk measure cannot establish safety.' };
}

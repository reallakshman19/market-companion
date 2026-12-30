import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { bank, infy, tcs } from '../desk/test/fundamentalHistory.mjs';
import { evidencePacket, analyseFiling } from '../shared/rank/fundamentals.js';

// Use the existing desktop harness for navigation and the portfolio flag only.
// Every value in each historical packet must match the actual issuer filing.
export async function checkFilings(page, go, app, shot) {
  const results = [];
  const panel = page.locator('.mc-fundamentals');
  const button = name => panel.getByRole('button', { name, exact:true });
  const region = panel.getByRole('region',{name:'Fundamental findings'});
  const sectorFlag = () => app.store.doc('rank','sectors')?.on === true;
  const count = app.portfolio.trades().length;
  assert.equal(sectorFlag(),false);
  for (const filing of [tcs,bank,infy]) {
    const key = 'NSE_EQ|' + filing.isin;
    await go('tab=invest&sub=stock&item=' + encodeURIComponent(key));
    await panel.getByText('Fundamental analysis',{exact:true}).waitFor();
    assert.equal(await panel.getAttribute('open'),null);
    await panel.getByText('Fundamental analysis',{exact:true}).click();
    const held = filing !== bank;
    await panel.getByText(filing.symbol + ' · ' + filing.isin + ' · ' + (held?'Held':'Not held'),{exact:true}).waitFor();
    await panel.locator('summary',{hasText:'Provider coverage'}).click();
    assert.equal(await panel.locator('details[open] li').count(),8);
    if (filing === infy) {
      await button('Paste columns').click();
      const [prior, row] = filing.annual;
      for (const [k,v] of Object.entries({asOf:filing.asOf,published:row.published,source:row.source,location:row.location,end:row.end,priorEnd:prior.end})) {
        await panel.locator('input[name="'+k+'"]').fill(v);
      }
      for (const k of ['unit','basis','kind']) await panel.locator('select[name="'+k+'"]').selectOption(filing[k]);
      const table = ['sales','profit','op','assets','equity','liabilities','eps'].map(k=>[k,row[k],prior[k]].join('\t')).join('\n');
      await panel.locator('textarea').fill(table);
    } else {
      await button('Paste filing JSON').click();
      if (filing === bank) {
        await panel.getByLabel('Filing JSON').fill(JSON.stringify(tcs));
        await button('Analyse filing').click();
        await panel.getByRole('alert').filter({hasText:'Check symbol and ISIN'}).waitFor();
        assert.equal(await region.count(),0);
      }
      await panel.getByLabel('Filing JSON').fill(JSON.stringify(filing));
    }
    await button('Analyse filing').click();
    await region.getByText(/Entered filing/).waitFor();
    const label = filing === bank ? 'Advances / deposits' : filing === tcs ? 'Price / annual basic EPS' : 'Operating margin';
    const detail = region.locator('.mc-area details').filter({has:page.locator('summary',{hasText:label})});
    await detail.locator('summary').click();
    await detail.getByRole('link').first().waitFor();
    const links = await detail.locator('a').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
    assert.ok(links.includes(filing.annual[1].source));
    const [download] = await Promise.all([page.waitForEvent('download',{timeout:10000}),button('Export AI evidence').click()]);
    const packet = JSON.parse(await readFile(await download.path(),'utf8'));
    const expected = await evidencePacket(analyseFiling(filing,filing,filing.asOf));
    assert.deepEqual(packet,JSON.parse(JSON.stringify(expected)));
    const item = packet.report.findings.find(x=>x.label===label);
    assert.equal(item.value.toFixed(4),filing===bank?'95.4419':filing===tcs?'24.0815':'21.1184');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > document.documentElement.clientWidth+1),false);
    results.push([filing.symbol,held?'held':'unheld',label,item.value.toFixed(4),packet.runId].join(' '));
    await shot(page,'fundamentals-'+filing.symbol);
    await panel.locator('textarea').fill('');
    assert.equal(await region.count(),0);
  }
  assert.equal(sectorFlag(),false);
  results.push(await checkSteel(page,go,shot));
  assert.equal(sectorFlag(),false);
  assert.equal(app.portfolio.trades().length,count);
  return results.join(' | ');
}

async function checkSteel(page,go,shot) {
  const {tata}=await import('../desk/test/steelHistory.mjs');
  const panel=page.locator('.mc-fundamentals');
  const results=[];
  await go('tab=invest&sub=stock&item='+encodeURIComponent('NSE_EQ|'+tata(2025,10).isin));
  await panel.getByText('Fundamental analysis',{exact:true}).click();
  const click = name=>panel.getByRole('button',{name,exact:true}).click();
  await click('Paste filing JSON');
  for (const [year,years,gap] of [[2022,7,'11.8730'],[2024,9,'-5.4607'],[2025,10,'-0.9329']]) {
    const x=tata(year,years);
    const entry=panel.getByLabel('Filing JSON',{exact:true});
    await entry.fill(JSON.stringify({...x,steelYears:undefined}));
    await panel.locator('select[name=steelYears]').selectOption(String(years));
    assert.equal(await panel.getByRole('region',{name:'Steel history'}).count(),0);
    await click('Analyse filing');
    const history=panel.getByRole('region',{name:'Steel history'});
    await history.getByText('Check annual figures and sources').click();
    assert.equal(await history.locator('li a').count(),years);
    assert.equal(await history.locator('li a').first().getAttribute('href'),x.annual.at(-1).source);
    assert.ok((await history.innerText()).includes(String(Number(gap))+' pp'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
    const [download]=await Promise.all([page.waitForEvent('download'),click('Export AI evidence')]);
    const saved=JSON.parse(await readFile(await download.path(),'utf8'));
    assert.deepEqual(saved,await evidencePacket(analyseFiling(x,x,x.asOf)));
    assert.equal(saved.report.findings.find(f=>f.key==='steelGap').value.toFixed(4),gap);
    results.push([year,gap,saved.runId].join(' '));
    await shot(page,'steel-'+year);
  }
  return 'Steel '+results.join(' / ');
}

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
  assert.equal(app.portfolio.trades().length,count);
  return results.join(' | ');
}

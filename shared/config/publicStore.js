/** The public repository that holds the shared lists. It is named here only. */
export const PUBLIC_STORE = 'reallakshman-web/common';
export const storeFile = path => `https://raw.githubusercontent.com/${PUBLIC_STORE}/main/${path}`;
export const storeEditPage = path => `https://github.com/${PUBLIC_STORE}/edit/main/${path}`;
/** The public archive of news and official releases. `db-jobs/public` holds its programs. */
export const MARKET_DB = 'reallakshman-web/Market_DB';
export const archiveFile = (path, branch = 'main') => `https://raw.githubusercontent.com/${MARKET_DB}/${branch}/${path}`;
/** The branch with the built Market_Web, and the address GitHub gives it. */
export const SITE_BRANCH = 'site';
export const WEB_SITE = `https://${MARKET_DB.split('/')[0]}.github.io/${MARKET_DB.split('/')[1]}/`;
/** The download of Market_Desk, and the label beside the page that says which one is the newest. */
export const DESK_FILE = 'market-desk.zip';
export const DESK_LABEL = 'market-desk.json';

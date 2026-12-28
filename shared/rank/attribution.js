// Keep subsidiary and acronym matches available for review outside direct issuer counts.
const aliases={
  SBIN:/\bsbi (?:life|cards?|mutual|mf\b|securities|general|amc|funds?|caps?|capital markets|pension)/i,
  HDFCBANK:/\bhdfc (?:life|amc|mutual|mf\b|securities|ergo|asset management)/i,
  AXISBANK:/\baxis (?:securities|mutual|mf\b|direct|capital|amc)/i,
  KOTAKBANK:/\bkotak (?:securities|life|mahindra life|mutual|mf\b|amc|alternates|institutional|insights)/i,
  ICICIBANK:/\bicici (?:lombard|prudential|securities|direct|p[r]?u\b)/i,
  RELIANCE:/\breliance (?:power|infra|capital|communications|naval|home finance|retail|defence|nippon)/i,
  LT:/\bl&t (?:finance|technology|tech services|realty|semiconductor|mutual)/i,
  ITC:/\bitc (?:hotels?|infotech)|\binput tax credit|\b(?:allows?|denies|claims?|disallows?) ITC\b|\b(?:gst|gstat)\b.*\bitc\b/i,
  TCS:/\btcs (?:return|filing|collection|on|rate|refund|deduction|exemption|liability|threshold)|\btds\b|tax collected at source|\bnro\b|remittance|foreign trips?|overseas tour|\d%\s*tcs\b/i,
  LIC:/\blic (?:housing|mutual|mf\b)/i,
  TITAN:/\b(?:industry|tech|banking|business|lost a|steel|industrial) titan\b/i
};
const explicit={SBIN:/state bank of india|\bsbi (?:bank|shares?|stock)\b/i,HDFCBANK:/hdfc bank/i,
  AXISBANK:/axis bank/i,KOTAKBANK:/kotak (?:mahindra )?bank/i,ICICIBANK:/icici bank/i,
  RELIANCE:/reliance industries|\bril\b/i,LT:/larsen (?:and|&) toubro/i,ITC:/itc (?:ltd|limited|shares|stock)\b/i,
  TCS:/tata consultancy|tcs (?:shares|stock)\b/i,LIC:/life insurance corporation/i,TITAN:/titan company/i};
export function attribution(symbol,title){
  if(explicit[symbol]?.test?.(title))return 'Explicit issuer';
  if(symbol==='RELIANCE'&&/\breliance (?:on|jio)|self-reliance|reduce .*reliance|reliance, .*corporate battles/i.test(title))return 'Review related name or acronym';
  if(symbol==='TITAN'&&/titan tubulars/i.test(title))return 'Review related name or acronym';
  if(symbol==='ICICIBANK'&&/icici (?:life|sec\b|report)/i.test(title))return 'Review related name or acronym';
  if(symbol==='HDFCBANK'&&/hdfc (?:sec\b|capital|defence)|hdfc, .*funds/i.test(title))return 'Review related name or acronym';
  if(symbol==='KOTAKBANK'&&/kotak (?:sec\b|flags|revises|mahindra (?:mutual|amc)|neo|report|healthcare|explains|to lead)|uday kotak|:\s*kotak\s*$/i.test(title))return 'Review related name or acronym';
  if(aliases[symbol]?.test?.(title))return 'Review related name or acronym';
  return 'Source tag';
}

export function GET() {
  const configured=Boolean(process.env.TORVIKO_API_KEY?.trim());
  return Response.json({provider:'Torviko',configured,paymentVerified:false,...(!configured?{missing:['TORVIKO_API_KEY']}:{})},
    {status:configured?200:503,headers:{'Cache-Control':'no-store'}});
}

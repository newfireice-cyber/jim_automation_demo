/**
 * Fictional orders for Rumah Kecil Studio.
 * The unit test checks this text against sample-data/orders-sample.csv.
 * Blank shipping_fee means "use the default on the Fees tab".
 */

function sampleOrdersCsv() {
  return ''
    + 'order_id,date,platform,sku,product_name,qty,line_sales,voucher,shipping_fee,status\n'
    + 'RK-1001,2026-11-02,Shopee,RK-CANDLE-01,Soy Candle 180g,2,58.00,0,5.20,completed\n'
    + 'RK-1002,2026-11-03,TikTok Shop,RK-MUG-03,Stoneware Mug,1,32.00,5.00,,completed\n'
    + 'RK-1003,2026-11-05,Shopee,RK-TOWEL-02,Cotton Hand Towel,3,54.00,0,4.50,cancelled\n'
    + 'RK-1004,2026-11-08,TikTok Shop,RK-SOAP-05,Lemongrass Soap Set,2,36.00,0,3.00,completed\n'
    + 'RK-1005,2026-11-12,Shopee,RK-BASKET-04,Rattan Basket S,1,42.00,4.00,6.00,completed\n'
    + 'RK-1006,2026-11-15,Shopee,RK-TRAY-06,Wooden Tray,1,39.00,0,,refunded\n'
    + 'RK-1007,2026-11-18,TikTok Shop,RK-CANDLE-01,Soy Candle 180g,1,29.00,0,4.00,completed\n'
    + 'RK-1008,2026-11-21,Shopee,RK-MUG-03,Stoneware Mug,4,112.00,10.00,7.50,completed\n'
    + 'RK-1009,2026-11-25,TikTok Shop,RK-TOWEL-02,Cotton Hand Towel,2,36.00,0,,completed\n'
    + 'RK-1010,2026-11-28,Shopee,RK-UNKNOWN,Mystery Item,1,20.00,0,4.00,completed\n'
    + 'RK-1011,2026-12-02,Shopee,RK-SOAP-05,Lemongrass Soap Set,3,54.00,6.00,5.00,completed\n'
    + 'RK-1012,2026-12-04,TikTok Shop,RK-BASKET-04,Rattan Basket S,1,45.00,0,5.50,completed\n'
    + 'RK-1013,2026-12-06,Shopee,RK-TRAY-06,Wooden Tray,2,78.00,0,6.50,completed\n'
    + 'RK-1014,2026-12-08,TikTok Shop,RK-MUG-03,Stoneware Mug,2,60.00,8.00,,unpaid\n'
    + 'RK-1015,2026-12-09,Shopee,RK-CANDLE-01,Soy Candle 180g,1,29.00,0,4.20,completed\n';
}

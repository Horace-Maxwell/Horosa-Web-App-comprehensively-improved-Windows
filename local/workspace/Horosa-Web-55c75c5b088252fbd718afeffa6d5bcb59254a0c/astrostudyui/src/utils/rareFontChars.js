// 随软件带的罕见字字体(assets/horosa-rare-cjk.woff2,family「HorosaRareCJK」)收了哪些字 —— 由 scripts/build-rare-font.py 生成,勿手改。
// 字形取自 Jigmo(CC0 1.0,字形源自 GlyphWiki),只截取软件里实际出现的扩展 B 及以后的字(典籍书库正文 + 前端数据 + 罕见字登记表)。
// 这些字在带了这款字体的字体栈里一定画得出;登记表里有、这里没有的字仍走本机探测与回退写法。
export const RARE_FONT_FAMILY = 'HorosaRareCJK';
export const RARE_FONT_CHARS = '𠂻𠉀𠉵𠍴𠎝𠏉𠑩𠒋𠖇𠗣𠞰𠢐𠫭𠯒𠯣𠹑𠻳𠼱𡉌𡊮𡖖𡖥𡙇𡛖𡛸𡝢𡢘𡧯𡨋𡨕𡨚𡻕𢃄𢉱𢎞𢓺𢖍𢘆𢙅𢙣𢡟𢦙𢷬𣅿𣈆𣑽𣗳𣙗𣪚𣲖𣺌𤇺𤋜𤓰𤕠𤠔𤣥𤤌𤥨𤧣𤨏𤯝𤼎𤼵𤾉𥁃𥅆𥅠𥅡𥆟𥘉𥘩𥙷𥙿𥚹𥜗𥦗𥦬𥧲𥪡𥱧𥴡𦂯𦂳𦉑𦋅𦍑𦕈𦙍𦣱𦦨𦴑𦵏𦵔𧇊𧈅𧋈𧋒𧖟𧗊𧘂𧝋𧵥𧷤𧺫𧻞𨁖𨓜𨓦𨖚𨗳𨠩𨦣𨦯𨩎𨲞𨲠𨶒𨸩𨼆𨽻𨿽𩃱𩍐𩔖𩔗𩕄𩥇𩲃𩳐𩵄𪃿𪖣𫄨𫉬𫎇𫓧𫝊𫝑𬋩𬎼𬒳𬗟𬣙𭭕';

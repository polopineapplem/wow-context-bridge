import pathlib, json, tempfile
ROOT = pathlib.Path(__file__).resolve().parents[1]
from lupa.lua51 import LuaRuntime
lua=LuaRuntime(unpack_returned_tuples=True)
lua.execute('''
lines={}; timers={}; combat=false
function time() return 1795752000 end
function UnitName() return '亡灵','法师' end
function UnitClass() return '法师','MAGE',8 end
function UnitRace() return '亡灵','Scourge',5 end
function UnitLevel() return 22 end
function GetRealmName() return 'Forever' end
function GetBuildInfo() return '1.60.1','71139','',16001 end
function GetLocale() return 'zhCN' end
function GetZoneText() return '贫瘠之地' end
function GetSubZoneText() return '棘齿城' end
function InCombatLockdown() return combat end
function LoggingChat() return true end
function SendSystemMessage(s) lines[#lines+1]=s end
function ChatFrame_AddMessageEventFilter(_,fn) filter=fn end
function CreateFrame() return {RegisterEvent=function() end,SetScript=function(_,_,fn) event=fn end} end
C_Timer={After=function(_,fn) timers[#timers+1]=fn end,NewTicker=function(_,fn) tick=fn end}
questLog={{isHeader=true,title='贫瘠之地',questID=0},{questID=123,title='北方城堡的火炮',level=21,suggestedGroup=0},
  {isHeader=true,title='副本',questID=0},{questID=124,title='长任务',level=24,suggestedGroup=5}}
questTexts={[2]='把3枚徽章交给十字路口的某人。',[4]=string.rep('很长',400)}
selected=7; textCalls=0
C_QuestLog={GetNumQuestLogEntries=function() return #questLog end,GetInfo=function(i) return questLog[i] end,
GetQuestObjectives=function() return {{text='徽章：3/10',finished=false,numFulfilled=3,numRequired=10}} end,
IsComplete=function() return false end,GetAllCompletedQuestIDs=function() return {1,2,3} end,
GetQuestsOnMap=function(map) return {{questID=123,x=0.4,y=0.6}} end}
function GetQuestLogSelection() return selected end
function SelectQuestLogEntry(i) selected=i end
function GetQuestLogQuestText() textCalls=textCalls+1; return 'desc',questTexts[selected] end
C_Map={GetBestMapForUnit=function() return 1413 end,GetMapInfo=function() return {name='贫瘠之地'} end,
GetPlayerMapPosition=function() return {x=0.5,y=0.3} end}
function GetInventoryItemID(_,slot) if slot==16 then return 456 end end
function GetInventoryItemLink(_,slot) if slot==16 then return '|Hitem:456|h[测试法杖]|h' end end
function drain() while #timers>0 do local f=table.remove(timers,1);f() end end
''')
lua.execute((ROOT / 'LocalContext' / 'LocalContext.lua').read_text('utf-8'))
lua.execute("event(nil,'PLAYER_ENTERING_WORLD');drain()")
lines=list(lua.globals().lines.values())
payload=''.join(x.split(' ')[-1] for x in lines if x.startswith('LCB1 '))
s=json.loads(bytes.fromhex(payload))
assert s['quests'][0]['name']=='北方城堡的火炮'
assert 'probe' not in s, 'first snapshot goes out before the automatic probe (10 s after login)'
q1,q2=s['quests']
assert q1['header']=='贫瘠之地' and q2['header']=='副本', 'quest log header (zone/category) from the client'
assert q1['level']==21 and 'suggestedGroup' not in q1 and q2['suggestedGroup']==5
assert q1['objectivesText']=='把3枚徽章交给十字路口的某人。'
assert len(q2['objectivesText'].encode('utf-8'))<=600, 'long text truncated on a UTF-8 boundary (payload decoded fine)'
assert q1['poi']=={'mapID':1413,'x':40,'y':60} and 'poi' not in q2
assert lua.globals().selected==7, 'quest log selection restored'
assert s['api']['GetQuestLogQuestText'] is True and s['api']['C_QuestLog.GetNextWaypoint'] is False
calls=lua.globals().textCalls
assert s['character']['name']=='亡灵 法师'
assert s['equipment'][15]['name']=='测试法杖'
assert s['completedQuestIDs']==[1,2,3]
assert s['location']['x']==50
# Transport output validated in memory; do not write over real player data.
lua.execute('lines={};combat=true;tick();drain()')
assert len(lua.globals().lines)==0
lua.execute('combat=false;C_QuestLog.GetAllCompletedQuestIDs=nil;tick();drain()')
lines=list(lua.globals().lines.values())
s=json.loads(bytes.fromhex(''.join(x.split(' ')[-1] for x in lines if x.startswith('LCB1 '))))
assert s['capabilities']['completedQuests'] is False and [e['section'] for e in s['errors'] if e['section']=='completedQuests']==['completedQuests']
assert s['character']['level']==22
assert lua.globals().textCalls==calls, 'quest text cached per quest ID (read once)'
# A client without the optional quest APIs still exports quests, just without the extra fields.
lua.execute('GetQuestLogQuestText=nil;SelectQuestLogEntry=nil;GetQuestLogSelection=nil;C_QuestLog.GetQuestsOnMap=nil')
lua.execute('lines={};tick();drain()')
s=json.loads(bytes.fromhex(''.join(x.split(' ')[-1] for x in lua.globals().lines.values() if x.startswith('LCB1 '))))
assert s['capabilities']['quests'] is True and len(s['quests'])==2 and 'poi' not in s['quests'][0]
assert s['quests'][0]['objectivesText']  # cached from before; new quests would simply lack it
assert s['api']['GetQuestLogQuestText'] is False
# Without the batch 1 APIs (this mock so far): each section fails alone, nothing invented (D26).
for sec in ['experience', 'money', 'bindLocation', 'bags', 'skills', 'talents']:
    assert s['capabilities'][sec] is False, sec
assert s['capabilities']['money'] is False and 'money' not in s and 'talents' not in s and 'bags' not in s
assert s['api']['GetMoney'] is False and s['api']['C_GameRules'] is False
# The probe ran by itself after login (D27); nobody typed a command.
assert s['probe']['functions']['GetMoney'] is False and s['probe']['functions']['GetTalentInfo'] is False

# ---------- Batch 1 (D26): experience, money, hearth, bags, skills, talents ----------
lua.execute('''
function UnitXP() return 1200 end
function UnitXPMax() return 9800 end
function GetXPExhaustion() return 4000 end
function GetMoney() return 123456 end
function GetBindLocation() return '十字路口' end
NUM_BAG_SLOTS=1
bagItems={[0]={[1]={itemID=6948,stackCount=1,quality=1,hyperlink='|Hitem:6948|h[炉石]|h'},
  [2]={itemID=5000,stackCount=3,quality=1,hyperlink='|Hitem:5000|h[任务物品]|h'},
  [3]={itemID=159,stackCount=5,quality=1,hyperlink='|Hitem:159|h[清凉的泉水]|h'},
  [4]={itemID=159,stackCount=7,quality=1,hyperlink='|Hitem:159|h[清凉的泉水]|h'},
  [5]={itemID=777,stackCount=2,quality=0,hyperlink='|Hitem:777|h[破布]|h'}},
  [1]={[1]={itemID=858,stackCount=4,quality=1}}}
C_Container={GetContainerNumSlots=function(b) return b==0 and 6 or 2 end,
  GetContainerItemInfo=function(b,sl) return bagItems[b] and bagItems[b][sl] end,
  GetContainerItemQuestInfo=function(b,sl) if b==0 and sl==2 then return {isQuestItem=true,questID=123} end return {isQuestItem=false} end}
classes={[6948]=15,[5000]=12,[159]=0,[777]=15,[858]=0}
function GetItemInfoInstant(id) return id,'t','s','',0,classes[id],0 end
C_Item={GetItemNameByID=function(id) if id==858 then return '次级治疗药水' end end}
skillLines={{'专业',true,true},{'采矿',false,nil,75,0,0,150,true},{'辅助技能',true,false},{'武器技能',true,true},{'法杖',false,nil,100,0,5,110,false}}
function GetNumSkillLines() return #skillLines end
function GetSkillLineInfo(i) return unpack(skillLines[i]) end
function GetNumTalentTabs() return 3 end
function GetTalentTabInfo(t) return ({'奥术','火焰','冰霜'})[t],'icon',t==3 and 11 or 0,'bg' end
function GetNumTalents(t) return t==3 and 2 or 1 end
function GetTalentInfo(t,i) if t==3 then return 'x','i',1,i,i==1 and 5 or 6,5 end return 'y','i',1,1,0,5 end
function UnitCharacterPoints() return 2,0 end
function GetNumTalentGroups() return 1 end
function GetActiveTalentGroup() return 1 end
C_GameRules={GetActiveGameMode=function() return 3 end,IsHardcore=function() return false end,SetThing=function() error('must not be called') end,GetWithArg=function(x) assert(x) end}
C_LegacyProgress={GetPoints=function() return {total=12,spent=4} end}
lines={};tick();drain()
''')
s=json.loads(bytes.fromhex(''.join(x.split(' ')[-1] for x in lua.globals().lines.values() if x.startswith('LCB1 '))))
for sec in ['experience', 'money', 'bindLocation', 'bags', 'skills', 'talents']:
    assert s['capabilities'][sec] is True, sec
assert s['experience']=={'xp':1200,'xpMax':9800,'rested':4000}
assert s['money']==123456 and s['bindLocation']=='十字路口'
b=s['bags']
assert b['slots']==8 and b['free']==2, b
assert b['questItems']==[{'id':5000,'name':'任务物品','count':3,'questID':123}]
assert b['consumables']==[{'id':159,'name':'清凉的泉水','count':12},{'id':858,'name':'次级治疗药水','count':4}], 'stacks summed; name from item cache'
assert b['junk']=={'count':2,'stacks':1}
assert s['skills'][0]=={'header':'专业','name':'采矿','rank':75,'maxRank':150,'abandonable':True}
assert s['skills'][1]['header']=='武器技能' and s['skills'][1]['modifier']==5 and s['skillsMayBeIncomplete'] is True, 'collapsed header reported, not expanded'
t=s['talents']
assert [x['name'] for x in t['tabs']]==['奥术','火焰','冰霜'] and [x['pointsSpent'] for x in t['tabs']]==[0,0,11]
assert t['pointsSpent']==11 and t['unspent']==2 and t['groups']==1 and t['activeGroup']==1
assert 'professions' not in s and s['api']['GetProfessions'] is False
# The other GetTalentTabInfo layout (id, name, description, icon, points) without GetTalentInfo.
lua.execute('''GetTalentInfo=nil; function GetTalentTabInfo(t) return 100+t,({'A','B','C'})[t],'d','i',t*2 end
UnitCharacterPoints=nil; function GetUnspentTalentPoints() return 0 end
lines={};tick();drain()''')
s=json.loads(bytes.fromhex(''.join(x.split(' ')[-1] for x in lua.globals().lines.values() if x.startswith('LCB1 '))))
assert [x['name'] for x in s['talents']['tabs']]==['A','B','C'] and s['talents']['pointsSpent']==12 and s['talents']['unspent']==0

# ---------- automatic probe: sent with 4 snapshots, then dropped; once per login ----------
snap = lambda: json.loads(bytes.fromhex(''.join(x.split(' ')[-1] for x in lua.globals().lines.values() if x.startswith('LCB1 '))))
assert 'probe' in s, 'fourth snapshot after the probe still carries it'
lua.execute('lines={};tick();drain()')
assert 'probe' not in snap(), 'dropped after 4 snapshots'
lua.execute("lines={};event(nil,'PLAYER_LEAVING_WORLD');event(nil,'PLAYER_ENTERING_WORLD');drain();lines={};tick();drain()")
assert 'probe' not in snap(), 'a later loading screen does not run it again'

# ---------- /lcb probe (optional re-run) ----------
lua.execute("printed={}; print=function(m) printed[#printed+1]=m end; SlashCmdList.LOCALCONTEXT('probe'); lines={};tick();drain()")
assert lua.globals().SLASH_LOCALCONTEXT1=='/lcb' and 'probe recorded' in lua.globals().printed[1]
s=json.loads(bytes.fromhex(''.join(x.split(' ')[-1] for x in lua.globals().lines.values() if x.startswith('LCB1 '))))
pr=s['probe']
assert pr['functions']['GetMoney'] is True and pr['functions']['GetFactionInfo'] is False
assert pr['samples']['GetTalentTabInfo1']==[101,'A','d','i',2], pr['samples']['GetTalentTabInfo1']
assert pr['samples']['GetContainerItemInfo0_1']==[{'itemID':6948,'stackCount':1,'quality':1,'hyperlink':'|Hitem:6948|h[炉石]|h'}]
assert pr['samples']['GetNumFactions']=='missing'
assert 'C_GameRules' in pr['namespaces'] and 'C_LegacyProgress' in pr['namespaces']
assert pr['namespaceFunctions']['C_GameRules']==['GetActiveGameMode','GetWithArg','IsHardcore','SetThing']
assert pr['calls']['C_GameRules.GetActiveGameMode']==[3] and pr['calls']['C_GameRules.IsHardcore']==[False]
assert 'C_GameRules.SetThing' not in pr['calls'], 'only Get/Is/Has getters are called'
assert 'error' in pr['calls']['C_GameRules.GetWithArg'], 'a getter that needs arguments fails safely'
assert pr['calls']['C_LegacyProgress.GetPoints']==[{'total':12,'spent':4}]
assert 'C_Timer' in pr['namespaces'] and 'C_Timer' not in pr['namespaceFunctions']
print('PASS batch 1 (D26): experience, money, hearth, bag summary, skills, talents (two layouts), missing APIs isolated')
print('PASS /lcb probe: function existence, raw samples, C_ namespaces, getters of rule-set/legacy namespaces only')
print('PASS Lua 5.1 actual addon execution with mock APIs: Chinese, equipment, quests, coordinates, combat suppression, unsupported API isolation')
print('PASS Forever quest fields: header, level, suggestedGroup, objectivesText (cached, UTF-8 safe, selection restored), poi, api probe')

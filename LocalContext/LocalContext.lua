-- Original implementation, MIT. Forever 1.60.1 only; no gameplay actions.
local sending, busy, active, seq = false, false, false, 0
local session = tostring(time()) .. "-" .. tostring(math.random(100000,999999))
local function quote(s)
  return '"' .. tostring(s):gsub('[%z\1-\31\\"]', function(c)
    return string.format('\\u%04x', string.byte(c))
  end) .. '"'
end
local function json(v)
  if type(v)=='string' then return quote(v) end
  if type(v)=='number' or type(v)=='boolean' then return tostring(v) end
  if type(v)~='table' then return 'null' end
  local parts={}
  if v._array then
    for i=1,(v.n or #v) do parts[#parts+1]=json(v[i]) end
    return '['..table.concat(parts,',')..']'
  end
  for k,x in pairs(v) do parts[#parts+1]=quote(k)..':'..json(x) end
  return '{'..table.concat(parts,',')..'}'
end
-- Quest objective summary ("bring X to Y at Z") from the client, cached per quest ID because it
-- never changes. Reading it selects the quest log entry; the previous selection is restored.
local textCache={}
local function questText(index,questID)
  if textCache[questID]~=nil then return textCache[questID] or nil end
  if not GetQuestLogQuestText then textCache[questID]=false; return nil end
  local ok,_,objText=pcall(function()
    if SelectQuestLogEntry and GetQuestLogSelection then
      local prev=GetQuestLogSelection()
      SelectQuestLogEntry(index)
      local d,o=GetQuestLogQuestText()
      SelectQuestLogEntry(prev or 0)
      return d,o
    elseif C_QuestLog.GetSelectedQuest and C_QuestLog.SetSelectedQuest then
      local prev=C_QuestLog.GetSelectedQuest()
      C_QuestLog.SetSelectedQuest(questID)
      local d,o=GetQuestLogQuestText(index)
      C_QuestLog.SetSelectedQuest(prev or 0)
      return d,o
    end
  end)
  if ok and type(objText)=='string' and objText~='' then
    -- Cut long text on a UTF-8 character boundary; the reader rejects invalid UTF-8.
    if #objText>600 then objText=objText:sub(1,600):gsub('[\192-\255][\128-\191]*$','') end
    textCache[questID]=objText
    return objText
  end
  return nil  -- text may not be loaded yet; try again next snapshot
end
-- Optional APIs (D26): looked up by name, never assumed. 'C_Container.GetContainerItemInfo' or 'GetMoney'.
local function api(path)
  local ns,fn=path:match('^([%w_]+)%.([%w_]+)$')
  if ns then local t=_G[ns]; return type(t)=='table' and type(t[fn])=='function' and t[fn] or nil end
  return type(_G[path])=='function' and _G[path] or nil
end
local BATCH1={'UnitXP','UnitXPMax','GetXPExhaustion','GetMoney','GetBindLocation',
  'C_Container.GetContainerNumSlots','C_Container.GetContainerItemInfo','C_Container.GetContainerItemQuestInfo',
  'GetContainerNumSlots','GetContainerItemInfo','GetItemInfoInstant',
  'GetNumSkillLines','GetSkillLineInfo','GetProfessions','GetProfessionInfo',
  'GetNumTalentTabs','GetTalentTabInfo','GetNumTalents','GetTalentInfo','UnitCharacterPoints','GetUnspentTalentPoints',
  'GetNumTalentGroups','GetActiveTalentGroup'}
local function itemName(id,link)
  local n=link and link:match('%[(.-)%]')
  if id and not n and C_Item and C_Item.GetItemNameByID then n=C_Item.GetItemNameByID(id) end
  return n
end
local function sorted(map,limit)
  local out={_array=true}
  for _,e in pairs(map) do out[#out+1]=e end
  table.sort(out,function(a,b) return a.id<b.id end)
  while #out>limit do out[#out]=nil end
  return out
end
local probeResult,probeSends=nil,0
local PROBE_SENDS=4  -- probe results ride along with this many snapshots, then are dropped
local function snapshot()
  local name,surname=UnitName('player')
  if surname and surname~='' then name=name..' '..surname end
  local class,token,classID=UnitClass('player')
  local race,_,raceID=UnitRace('player')
  local version,build,_,interface=GetBuildInfo()
  local s={schemaVersion=1,capturedAt=time(),session=session,sequence=seq,
    client={version=version,build=build,interface=interface,locale=GetLocale()},
    character={name=name,realm=GetRealmName(),class=class,classToken=token,classID=classID,race=race,raceID=raceID,level=UnitLevel('player')},
    quests={_array=true},equipment={_array=true},capabilities={},errors={_array=true}}
  local function read(key,fn)
    local ok,err=pcall(fn)
    s.capabilities[key]=ok
    if not ok then s.errors[#s.errors+1]={section=key,message=tostring(err)} end
  end
  -- Which optional quest APIs this Forever client has (D19). Recorded so advice never assumes them.
  local apis={}
  for _,n in ipairs({'GetQuestsOnMap','GetNextWaypoint','GetSelectedQuest','SetSelectedQuest'}) do apis['C_QuestLog.'..n]=C_QuestLog[n]~=nil end
  for _,n in ipairs({'GetQuestLogQuestText','SelectQuestLogEntry','GetQuestLogSelection'}) do apis[n]=_G[n]~=nil end
  for _,n in ipairs(BATCH1) do apis[n]=api(n)~=nil end
  apis.C_GameRules=type(C_GameRules)=='table'
  s.api=apis
  read('quests',function()
    local collapsed,header=false,nil
    local onMap={}
    local map=C_Map.GetBestMapForUnit('player')
    if map and C_QuestLog.GetQuestsOnMap then
      local ok,list=pcall(C_QuestLog.GetQuestsOnMap,map)
      if ok and type(list)=='table' then
        for _,m in ipairs(list) do if m.questID then onMap[m.questID]={mapID=map,x=m.x and m.x*100,y=m.y and m.y*100} end end
      end
    end
    for i=1,C_QuestLog.GetNumQuestLogEntries() do
      local q=C_QuestLog.GetInfo(i)
      if q and q.isHeader then header=q.title; if q.isCollapsed then collapsed=true end end
      if q and not q.isHeader and not q.isHidden and q.questID>0 then
        local objectives={_array=true}
        for _,o in ipairs(C_QuestLog.GetQuestObjectives(q.questID) or {}) do
          objectives[#objectives+1]={text=o.text,type=o.type,finished=o.finished,numFulfilled=o.numFulfilled,numRequired=o.numRequired}
        end
        local e={id=q.questID,name=q.title,complete=C_QuestLog.IsComplete(q.questID),objectives=objectives,
          header=header,level=q.level,suggestedGroup=(q.suggestedGroup and q.suggestedGroup>0) and q.suggestedGroup or nil,
          objectivesText=questText(i,q.questID),poi=onMap[q.questID]}
        if C_QuestLog.GetNextWaypoint then
          local ok,wm,wx,wy=pcall(C_QuestLog.GetNextWaypoint,q.questID)
          if ok and wm and wx then e.waypoint={mapID=wm,x=wx*100,y=wy*100} end
        end
        s.quests[#s.quests+1]=e
      end
    end
    s.questLogMayBeIncomplete=collapsed
  end)
  read('completedQuests',function()
    local ids=C_QuestLog.GetAllCompletedQuestIDs()
    assert(type(ids)=='table','completed quest list unavailable')
    ids._array=true; s.completedQuestIDs=ids
  end)
  read('location',function()
    local map=C_Map.GetBestMapForUnit('player')
    local info=map and C_Map.GetMapInfo(map)
    local p=map and C_Map.GetPlayerMapPosition(map,'player')
    s.location={mapID=map,mapName=info and info.name,zone=GetZoneText(),subzone=GetSubZoneText(),coordinateUnit='percent',coordinatesAvailable=p~=nil,x=p and p.x*100,y=p and p.y*100}
  end)
  read('equipment',function()
    for slot=1,19 do
      local id=GetInventoryItemID('player',slot)
      local link=GetInventoryItemLink('player',slot)
      local itemName=link and link:match('%[(.-)%]')
      if id and not itemName and C_Item and C_Item.GetItemNameByID then itemName=C_Item.GetItemNameByID(id) end
      s.equipment[#s.equipment+1]={slot=slot,id=id,name=itemName,empty=id==nil,namePending=id~=nil and itemName==nil}
    end
  end)
  -- Batch 1 (D26). Each section only uses APIs that exist; a missing one is an error in that section only.
  read('experience',function()
    assert(api('UnitXP') and api('UnitXPMax'),'UnitXP unavailable')
    local rested=api('GetXPExhaustion') and GetXPExhaustion() or nil
    s.experience={xp=UnitXP('player'),xpMax=UnitXPMax('player'),rested=rested}
  end)
  read('money',function() assert(api('GetMoney'),'GetMoney unavailable'); s.money=GetMoney() end)
  read('bindLocation',function() assert(api('GetBindLocation'),'GetBindLocation unavailable'); s.bindLocation=GetBindLocation() end)
  read('bags',function()
    local numSlots=api('C_Container.GetContainerNumSlots') or api('GetContainerNumSlots')
    assert(numSlots,'container API unavailable')
    local newInfo=api('C_Container.GetContainerItemInfo')
    local questInfo=api('C_Container.GetContainerItemQuestInfo')
    local instant=api('GetItemInfoInstant')
    local slots,used,quest,cons,junk=0,0,{},{},{count=0,stacks=0}
    for bag=0,(NUM_BAG_SLOTS or 4) do
      local n=numSlots(bag) or 0
      slots=slots+n
      for slot=1,n do
        local id,count,quality,link
        if newInfo then
          local i=newInfo(bag,slot)
          if i then id,count,quality,link=i.itemID,i.stackCount,i.quality,i.hyperlink end
        elseif api('GetContainerItemInfo') then
          local _,c,_,q,_,_,l,_,_,iid=GetContainerItemInfo(bag,slot)
          id,count,quality,link=iid,c,q,l
        end
        if id then
          used=used+1; count=count or 1
          local qid,isQuest=nil,false
          if questInfo then local qi=questInfo(bag,slot); if qi then qid=qi.questID; isQuest=qi.isQuestItem or qid~=nil end end
          local classID=instant and select(6,instant(id)) or nil
          if classID==12 then isQuest=true end
          if isQuest then
            local e=quest[id] or {id=id,name=itemName(id,link),count=0,questID=qid}
            e.count=e.count+count; quest[id]=e
          elseif classID==0 then
            local e=cons[id] or {id=id,name=itemName(id,link),count=0}
            e.count=e.count+count; cons[id]=e
          end
          if quality==0 then junk.count=junk.count+count; junk.stacks=junk.stacks+1 end
        end
      end
    end
    s.bags={slots=slots,free=slots-used,questItems=sorted(quest,40),consumables=sorted(cons,40),junk=junk}
  end)
  read('skills',function()
    assert(api('GetNumSkillLines') and api('GetSkillLineInfo'),'skill line API unavailable')
    local list,header,collapsed={_array=true},nil,false
    for i=1,GetNumSkillLines() do
      local name,isHeader,isExpanded,rank,_,mod,maxRank,abandonable=GetSkillLineInfo(i)
      if isHeader then header=name; if not isExpanded then collapsed=true end
      elseif name then list[#list+1]={header=header,name=name,rank=rank,maxRank=maxRank,modifier=(mod and mod~=0) and mod or nil,abandonable=abandonable and true or nil} end
    end
    s.skills=list; s.skillsMayBeIncomplete=collapsed  -- headers are never expanded by the addon
  end)
  if api('GetProfessions') and api('GetProfessionInfo') then
    read('professions',function()
      local list={_array=true}
      local idx={GetProfessions()}
      for k=1,5 do
        if idx[k] then local name,_,rank,maxRank=GetProfessionInfo(idx[k]); list[#list+1]={slot=k,name=name,rank=rank,maxRank=maxRank} end
      end
      s.professions=list
    end)
  end
  read('talents',function()
    assert(api('GetNumTalentTabs') and api('GetTalentTabInfo'),'talent API unavailable')
    local tabs,total={_array=true},0
    for t=1,GetNumTalentTabs() do
      local r={GetTalentTabInfo(t)}
      -- Two known layouts: (name, icon, points, ...) and (id, name, description, icon, points, ...).
      local name,points=r[1],r[3]
      if type(r[1])=='number' then name,points=r[2],r[5] end
      local spent=nil
      if api('GetNumTalents') and api('GetTalentInfo') then
        spent=0
        for i=1,GetNumTalents(t) or 0 do local rank=select(5,GetTalentInfo(t,i)); if type(rank)=='number' then spent=spent+rank end end
      end
      local pts=spent or (type(points)=='number' and points or nil)
      total=total+(pts or 0)
      tabs[#tabs+1]={name=type(name)=='string' and name or nil,pointsSpent=pts}
    end
    local unspent=nil
    if api('UnitCharacterPoints') then unspent=UnitCharacterPoints('player')
    elseif api('GetUnspentTalentPoints') then unspent=GetUnspentTalentPoints() end
    local groups=api('GetNumTalentGroups') and GetNumTalentGroups() or nil
    local active=api('GetActiveTalentGroup') and GetActiveTalentGroup() or nil
    s.talents={tabs=tabs,pointsSpent=total,unspent=type(unspent)=='number' and unspent or nil,groups=groups,activeGroup=active}
  end)
  if probeResult and probeSends>0 then s.probe=probeResult; probeSends=probeSends-1 end
  return s
end
-- API probe (D26, D27): read-only survey of which APIs this Forever client has and what they return.
-- Runs automatically once per login (out of combat); /lcb probe runs it again. Sent with the next
-- few snapshots; the reader saves it as probe.json. Calls only getters.
local function sample(...)
  local out={_array=true,n=select('#',...)}
  for i=1,out.n do
    local v=select(i,...)
    if type(v)=='table' then
      local t,c={},0
      for k,x in pairs(v) do
        if c>=30 then break end
        c=c+1
        local tx=type(x)
        t[tostring(k)]=(tx=='string' or tx=='number' or tx=='boolean') and x or ('<'..tx..'>')
      end
      out[i]=t
    elseif type(v)=='function' or type(v)=='userdata' then out[i]='<'..type(v)..'>'
    else out[i]=v end
  end
  return out
end
local function try(fn,...)
  if not fn then return 'missing' end
  local r={pcall(fn,...)}
  if not r[1] then return {error=tostring(r[2])} end
  return sample(unpack(r,2,table.maxn(r)))
end
local PROBE_EXTRA={'GetNumSpellTabs','GetSpellTabInfo','GetSpellBookItemInfo','GetSpellBookItemName','IsSpellKnown',
  'GetNumFactions','GetFactionInfo','GetNumSavedInstances','GetSavedInstanceInfo','GetNumCompanions','GetTrainerServiceInfo',
  'GetNumTradeSkills','GetTradeSkillInfo','C_TradeSkillUI.GetAllRecipeIDs','C_Spell.GetSpellInfo','C_SpellBook.GetNumSpellBookSkillLines',
  'C_Talent.GetNumTalentTabs','C_ClassTalents.GetActiveConfigID','GetRestState','IsResting','GetNumGroupMembers','GetGuildInfo',
  'GetCurrentTitle','GetPVPLifetimeStats','GetMaxPlayerLevel','C_CurrencyInfo.GetCurrencyListSize','C_CurrencyInfo.GetCurrencyListInfo'}
local PROBE_NS='GameRules|Legacy|Heritage|Inherit|Talent|Profession|TradeSkill|Camp|Account|Progress|Season|Challenge|Currency|Achievement|Forever|Camelot'
local function runProbe()
  local r={functions={},samples={},namespaces={_array=true},namespaceFunctions={},calls={}}
  for _,n in ipairs(BATCH1) do r.functions[n]=api(n)~=nil end
  for _,n in ipairs(PROBE_EXTRA) do r.functions[n]=api(n)~=nil end
  r.samples.GetTalentTabInfo1=try(api('GetTalentTabInfo'),1)
  r.samples.GetTalentInfo1_1=try(api('GetTalentInfo'),1,1)
  r.samples.GetNumTalentTabs=try(api('GetNumTalentTabs'))
  r.samples.UnitCharacterPoints=try(api('UnitCharacterPoints'),'player')
  r.samples.GetSkillLineInfo1=try(api('GetSkillLineInfo'),1)
  r.samples.GetProfessions=try(api('GetProfessions'))
  r.samples.GetContainerItemInfo0_1=try(api('C_Container.GetContainerItemInfo') or api('GetContainerItemInfo'),0,1)
  r.samples.GetContainerItemQuestInfo0_1=try(api('C_Container.GetContainerItemQuestInfo'),0,1)
  r.samples.GetItemInfoInstant6948=try(api('GetItemInfoInstant'),6948)
  r.samples.GetXPExhaustion=try(api('GetXPExhaustion'))
  r.samples.GetNumTalentGroups=try(api('GetNumTalentGroups'))
  r.samples.GetMaxPlayerLevel=try(api('GetMaxPlayerLevel'))
  r.samples.GetNumSpellTabs=try(api('GetNumSpellTabs'))
  r.samples.GetNumFactions=try(api('GetNumFactions'))
  r.samples.GetNumSavedInstances=try(api('GetNumSavedInstances'))
  r.samples.NUM_BAG_SLOTS=NUM_BAG_SLOTS
  local names={}
  for k,v in pairs(_G) do if type(k)=='string' and k:match('^C_') and type(v)=='table' then names[#names+1]=k end end
  table.sort(names)
  for _,k in ipairs(names) do
    r.namespaces[#r.namespaces+1]=k
    local hit=false
    for pat in PROBE_NS:gmatch('[^|]+') do if k:find(pat) then hit=true end end
    if hit then
      local fns={_array=true}
      for fk,fv in pairs(_G[k]) do if type(fv)=='function' and #fns<80 then fns[#fns+1]=fk end end
      table.sort(fns); r.namespaceFunctions[k]=fns
      -- Only rule-set and legacy namespaces: call their no-argument getters to see what they return.
      if k:find('GameRules') or k:find('Legacy') or k:find('Heritage') or k:find('Inherit') then
        for _,fk in ipairs(fns) do if fk:match('^Get') or fk:match('^Is') or fk:match('^Has') then r.calls[k..'.'..fk]=try(_G[k][fk]) end end
      end
    end
  end
  r.capturedAt=time()
  return r
end
local function doProbe()
  local ok,res=pcall(runProbe)
  probeResult=ok and res or {error=tostring(res)}
  probeSends=PROBE_SENDS
end
local probedThisLogin=false
local function autoProbe()
  if probedThisLogin then return end
  if InCombatLockdown() then C_Timer.After(15,autoProbe); return end
  probedThisLogin=true
  doProbe()
end
SLASH_LOCALCONTEXT1='/lcb'
SlashCmdList=SlashCmdList or {}
SlashCmdList.LOCALCONTEXT=function(msg)
  if tostring(msg):lower():match('probe') then
    doProbe()
    print('LocalContext: API probe recorded again (read-only); the reader saves it as probe.json.')
  else
    print('LocalContext: /lcb probe  - run the API probe again (it already runs once per login; read-only)')
  end
end
local function send(line)
  sending=true
  local ok=pcall(SendSystemMessage,line)
  sending=false
  return ok
end
ChatFrame_AddMessageEventFilter('CHAT_MSG_SYSTEM',function() return sending end)
local function emit()
  if busy or not active or InCombatLockdown() then return end
  local _,_,_,interface=GetBuildInfo()
  if interface~=16001 then return end
  if not SendSystemMessage then return end
  local ok=pcall(LoggingChat,true)
  if not ok then return end
  seq=seq+1
  local success,data=pcall(snapshot)
  if not success then return end
  local hex=json(data):gsub('.',function(c) return string.format('%02x',string.byte(c)) end)
  local queue={}
  local n=math.ceil(#hex/700)
  for i=1,n do queue[#queue+1]='LCB1 '..session..' '..seq..' '..i..' '..n..' '..hex:sub((i-1)*700+1,i*700) end
  -- Bounded padding pushes the client's chat buffer to disk; spread over frames.
  for i=1,58 do queue[#queue+1]='LCB1PAD '..string.rep('z',900) end
  busy=true
  local i=1
  local function pump()
    if not active then busy=false; return end
    for _=1,2 do if queue[i] then send(queue[i]); i=i+1 end end
    if i<=#queue then C_Timer.After(0,pump) else busy=false end
  end
  pump()
end
local f=CreateFrame('Frame')
f:RegisterEvent('PLAYER_ENTERING_WORLD'); f:RegisterEvent('PLAYER_LEAVING_WORLD')
f:SetScript('OnEvent',function(_,event)
  active=event=='PLAYER_ENTERING_WORLD'
  if active then C_Timer.After(3,emit); C_Timer.After(10,autoProbe) end
end)
C_Timer.NewTicker(15,emit)

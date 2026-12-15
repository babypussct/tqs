-- SPDX-License-Identifier: GPL-3.0-or-later

local gainInvoke = {
  heg__lvxian = true, ld__jihun = true,
  ld__quanji = true, ol_heg__quanji = true,
  guanyue = true, guizhu = true, hs__xunxun = true, ld__xunxun = true, xunxun = true,
  guixiu = true, quanbian = true,
  ld__guanxing = true, guanxing = true, hs__guanxing = true, wuxin = true,
  ld__qiuan = true, ld__jilis = true, ld__lordsunquan_shelie = true,
  ty_heg__jianliang = true, ty_heg__weicheng = true, ty_heg__youyan = true,
  ofl_heg__dujin = true, ofl_heg__tushe = true, ofl_heg__zhengnan = true, ol__qiluan = true,
  jizhan = true, heg__zhuosheng = true, ty_heg__guowu = true,
  duoshi = true, ld__lordsunquan_duoshi = true,
}

-- Preserve the canonical skill allowlist at the original invoke precedence.
return function(name)
  return gainInvoke[name] == true
end

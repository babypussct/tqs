-- SPDX-License-Identifier: GPL-3.0-or-later

local prompts = {
  ["#diaodu-invoke"] = true, ["#yishi-invoke"] = true,
  ["#kangkai-self"] = true, ["#ld__congcha-draw"] = true, ["#ld__tongdu-ask"] = true,
  ["#ofl_heg__kangkai-draw"] = true, ["#ol__wanwei1-invoke"] = true,
  ["#ol_heg__zongpei-invoke"] = true, ["#shilus-invoke"] = true,
  ["#ty_heg__chengshang-invoke"] = true, ["#ty_heg__zhukou"] = true,
}

-- Preserve the exact prompt allowlist at its original invoke precedence.
return function(key)
  return prompts[key] == true
end

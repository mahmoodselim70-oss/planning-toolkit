export const demoXER = [
  'ERMHDR\t23.12\t2026-12-26\tDemo',
  '%T\tPROJECT','%F\tproj_id\tproj_short_name','%R\t100\tDEMO-WATER',
  '%T\tPROJWBS','%F\twbs_id\tproj_id\tparent_wbs_id\twbs_short_name\twbs_name','%R\t10\t100\t0\tDEMO\tDemo water network','%R\t11\t100\t10\tCIV\tCivil works','%T\tTASK','%F\ttask_id\tproj_id\ttask_code\ttask_name\ttask_type\tstatus_code\tremain_drtn_hr_cnt\ttotal_float_hr_cnt\tphys_complete_pct\tcstr_type\ttarget_start_date\ttarget_end_date\twbs_id',
  '%R\t1\t100\tM100\tNotice to proceed\tTT_MILE\tTK_COMPLETE\t0\t0\t100\t\t2026-12-01\t2026-12-01\t10',
  '%R\t2\t100\tA110\tSurvey and setting out\tTT_Task\tTK_COMPLETE\t0\t0\t100\t\t2026-12-02\t2026-12-05\t11',
  '%R\t3\t100\tA120\tExcavate trench\tTT_Task\tTK_Active\t240\t0\t35\t\t2026-12-06\t2027-01-25\t11',
  '%R\t4\t100\tA130\tInstall water pipeline\tTT_Task\tTK_NotStart\t400\t-16\t0\tCS_MFO\t2027-01-26\t2027-03-10\t11',
  '%R\t5\t100\tA140\tTesting and commissioning\tTT_Task\tTK_NotStart\t64\t0\t0\t\t2027-03-11\t2027-03-20\t11',
  '%R\t6\t100\tA150\tPrepare handover documents\tTT_Task\tTK_NotStart\t40\t480\t0\t\t2027-03-05\t2027-03-20\t999',
  '%R\t7\t100\tM190\tProject completion\tTT_FinMile\tTK_NotStart\t0\t0\t0\t\t2027-03-21\t2027-03-21\t10',
  '%T\tTASKPRED','%F\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt',
  '%R\t2\t1\tPR_FS\t0','%R\t3\t2\tPR_FS\t0','%R\t4\t3\tPR_FS\t0','%R\t5\t4\tPR_FS\t0','%R\t7\t5\tPR_FS\t0','%R\t7\t6\tPR_FS\t0',
  '%T\tRSRC','%F\trsrc_id\trsrc_short_name\trsrc_name\trsrc_type','%R\t501\tEXC\tExcavation equipment\tRT_Equip','%R\t502\tPIPE\tWater pipeline\tRT_Mat',
  '%T\tTASKRSRC','%F\ttask_id\tproj_id\ttarget_cost\tact_reg_cost\tact_ot_cost\tremain_cost\trsrc_id\ttarget_qty\tact_reg_qty\tact_ot_qty\tremain_qty',
  '%R\t3\t100\t100000\t35000\t0\t65000\t501\t1000\t350\t0\t650','%R\t4\t100\t240000\t0\t0\t240000\t502\t800\t0\t0\t800','%E'
].join('\n');
export const updatedDemoXER = demoXER.replace('240\t0\t35','176\t0\t55').replace('400\t-16\t0','400\t-8\t0').replace('2027-01-26\t2027-03-10','2027-01-20\t2027-03-15')
  .replace('%R\t4\t3\tPR_FS\t0','%R\t4\t3\tPR_FS\t8')
  .replace('%R\t7\t6\tPR_FS\t0','%R\t7\t6\tPR_FS\t0\n%R\t6\t3\tPR_SS\t0')
  .replace('100000\t35000\t0\t65000\t501\t1000\t350\t0\t650','100000\t55000\t0\t45000\t501\t1000\t550\t0\t450');

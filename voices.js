function personas(...ids) {
  return ids.map(id => {
    const [speaker, , ...style] = id.split('_');
    const name = speaker[0].toUpperCase() + speaker.slice(1);
    return { id, name: `${name} (${style.join(' ')})` };
  });
}

export const voices = {
  hi: [
    { id: 'simran_hi_narration', name: 'Simran' },
    { id: 'roopa_hi_narration', name: 'Roopa' },
    { id: 'anand_hi_documentary', name: 'Anand' },
    { id: 'shilpa_hi_narration', name: 'Shilpa' },
    { id: 'ratan_hi_documentary', name: 'Ratan' },
    { id: 'tanya_hi_narration', name: 'Tanya' }
  ],
  en: [
    { id: 'shubh_en_audiobook', name: 'Shubh' },
    { id: 'simran_en_narration', name: 'Simran' },
    { id: 'sarang_en_narration', name: 'Sarang' },
    { id: 'aditi_en_stories', name: 'Aditi' },
    { id: 'girish_en_documentary', name: 'Girish' },
    { id: 'ishita_en_stories', name: 'Ishita' }
  ],
  bn: personas(
    'roopa_bn_conversational', 'arnab_bn_conversation', 'bimal_bn_suspense'
  ),
  gu: personas(
    'pooja_gu_conversational', 'bhavik_gu_conversation', 'pooja_gu_customer'
  ),
  kn: personas(
    'chaitra_kn_narration', 'hamsa_kn_narration', 'prajwal_kn_narration', 'suchitra_kn_narration',
    'chaitra_kn_conversation', 'chetan_kn_conversation', 'darshan_kn_customer', 'sahana_kn_customer',
    'spoorthi_kn_customer', 'manjunath_kn_ivr', 'yashas_kn_sales'
  ),
  ml: personas(
    'nimisha_ml_companion', 'anagha_ml_companion', 'midhun_ml_companion', 'sreejith_ml_customer'
  ),
  mr: personas(
    'mrunal_mr_narration', 'neha_mr_narration', 'ritu_mr_narration', 'soham_mr_narration',
    'mukul_mr_stories', 'rupali_mr_stories', 'ishita_mr_conversational', 'nilesh_mr_conversation',
    'ritu_mr_insurance'
  ),
  od: personas(
    'debasish_or_narration', 'prasanta_or_documentary', 'barsha_or_stories', 'soumya_or_stories',
    'jyotirmayee_or_edtech', 'niranjan_or_companion', 'rashmita_or_companion', 'ashis_or_customer',
    'ipsita_or_customer', 'manas_or_customer', 'snigdha_or_customer', 'subhashree_or_customer'
  ),
  pa: personas(
    'harpreet_pa_narration', 'anand_pa_conversation', 'anand_pa_customer', 'jaspal_pa_banking'
  ),
  ta: personas(
    'gokul_ta_narration', 'meenakshi_ta_narration', 'vijay_ta_narration', 'senthil_ta_documentary',
    'aravind_ta_suspense', 'aravind_ta_ads', 'arun_ta_customer', 'ilango_ta_customer',
    'nila_ta_customer', 'thenmozhi_ta_customer'
  ),
  te: personas(
    'pooja_te_conversation', 'kavitha_te_narration', 'lavanya_te_narration', 'mounika_te_narration',
    'raviteja_te_narration', 'tarun_te_narration', 'venkat_te_narration', 'chiranjeevi_te_stories',
    'harika_te_stories_dramatic', 'kavitha_te_conversation', 'charan_te_companion', 'sravani_te_companion',
    'bindu_te_customer', 'srinath_te_customer'
  )
};

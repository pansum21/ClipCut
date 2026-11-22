import shutil, os

src_dir = r'C:\Users\supri\.gemini\antigravity\brain\0eec4dfc-ab32-484e-859a-fefc4b0cea9a\browser_sandbox\screenshots'
dst_dir = r'C:\Users\supri\.gemini\antigravity\brain\40f0c43a-e71d-4b9d-8fcd-7688cc6edb9a'

shutil.copyfile(os.path.join(src_dir, 'step_3_shot_1_step_1_english.png'), os.path.join(dst_dir, 'pansum_clipcut_modern_english.png'))
shutil.copyfile(os.path.join(src_dir, 'step_5_shot_1_step_2_hindi.png'), os.path.join(dst_dir, 'pansum_clipcut_modern_hindi.png'))
shutil.copyfile(os.path.join(src_dir, 'step_9_shot_1_step_3_donation_modal.png'), os.path.join(dst_dir, 'pansum_clipcut_clean_donation_modal.png'))

print("All screenshots copied successfully!")

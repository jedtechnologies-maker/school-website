// Client-side script to handle admission form submission
document.addEventListener('DOMContentLoaded', () => {
  const passportInput = document.querySelector('input[name="passport_photograph"]');
  const passportPreview = document.getElementById('passportPreview');
  const passportPreviewImage = document.getElementById('passportPreviewImage');

  if (passportInput && passportPreview && passportPreviewImage) {
    passportInput.addEventListener('change', () => {
      const file = passportInput.files && passportInput.files[0];
      if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          passportPreviewImage.src = reader.result;
          passportPreviewImage.alt = `Passport preview for ${file.name}`;
          passportPreview.hidden = false;
        };
        reader.readAsDataURL(file);
      } else {
        passportPreviewImage.src = '';
        passportPreview.hidden = true;
      }
    });
  }

  const form = document.getElementById('admissionForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(form);

    const resp = await fetch('/api/admissions', {
      method: 'POST',
      body: formData
    });
    const data = await resp.json();
    if (data.success) {
      const phone = formData.get('phone_number') || '';
      window.location.href = `/confirmation.html?ref=${encodeURIComponent(data.reference_code)}&matric=${encodeURIComponent(data.matric_number)}&phone=${encodeURIComponent(phone)}`;
    } else {
      const resultDiv = document.getElementById('result');
      resultDiv.textContent = 'Submission failed: ' + (data.error || 'unknown');
    }
  });
});
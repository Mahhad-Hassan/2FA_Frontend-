app_name = "agrovisions_2fa"
app_title = "AgroVisions 2FA Setup"
app_publisher = "AgroVisions"
app_description = "Standalone authenticator setup link integration"
app_email = ""
app_license = "MIT"

before_request = ["agrovisions_2fa.patches.install_qr_link_override"]
after_request = ["agrovisions_2fa.patches.set_no_store_headers"]

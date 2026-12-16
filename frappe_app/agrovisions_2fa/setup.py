from setuptools import find_packages, setup


setup(
    name="agrovisions_2fa",
    version="0.0.1",
    description="Standalone Frappe authenticator setup link integration",
    author="AgroVisions",
    packages=find_packages(),
    include_package_data=True,
    zip_safe=False,
)

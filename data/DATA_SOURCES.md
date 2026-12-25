# Data Sources

These files are gitignored (too large for git) and must be downloaded separately before running the backend's data-loading code (`backend/app/data/*.py`).

## `h233cb.pdf`
MEPS HC-233 Codebook — 2021 Full-Year Use and Insurance Consolidated Data File.
Agency for Healthcare Research and Quality (AHRQ).
- Codebook: https://meps.ahrq.gov/data_stats/download_data/pufs/h233/h233cb.pdf
- Full PUF download/codebook index: https://meps.ahrq.gov/data_stats/download_data_files_codebook.jsp

## `plan_attributes_PUF.csv`
CMS Health Insurance Exchange Plan Attributes PUF, Plan Year 2025.
- CMS Marketplace PUF page: https://www.cms.gov/marketplace/resources/data/public-use-files
- data.gov catalog entry: https://catalog.data.gov/dataset/plan-attributes-puf-py2025

## `drug_costs/`
MEPS HC-239A Codebook — 2022 Prescribed Medicines Public Use File.
Agency for Healthcare Research and Quality (AHRQ).
- Same PUF index as above (file H239): https://meps.ahrq.gov/data_stats/download_data_files_codebook.jsp

## `ComorbidityNetworksData/`
"Comorbidity Networks From Population-Wide Health Data: Aggregated Data of 8.9M Hospital Patients (1997-2014)."
Four subfolders: Prevalence, ContingencyTables, AdjacencyMatrices, Graphs-gexffiles.
- Figshare dataset: https://figshare.com/articles/dataset/Comorbidity_Networks_From_Population-Wide_Health_Data_Aggregated_Data_of_8_9M_Hospital_Patients_1997-2014_/27102553
- Paper (Nature Scientific Data): https://www.nature.com/articles/s41597-025-04508-9
- Paper (PMC): https://pmc.ncbi.nlm.nih.gov/articles/PMC11799221/
- Code/repo: https://github.com/elmadervic/Comorbidity-Networks-From-Population-Wide-Health-Data
